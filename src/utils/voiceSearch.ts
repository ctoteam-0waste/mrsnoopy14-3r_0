import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

// Voice search with the device's own speech-to-text (KAR-1231).
// Website: the browser's SpeechRecognition (Chrome, Edge, Safari).
// Android and iOS: the expo-speech-recognition native module. Builds made before it was added
// do not have the module, so the mic stays hidden there instead of crashing.

export type VoiceState = 'idle' | 'listening' | 'not-understood' | 'denied' | 'error';

const LANG = 'en-IN';

function webRecognition(): any {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function nativeModule(): any {
  if (Platform.OS === 'web') return null;
  try {
    const m = require('expo-speech-recognition').ExpoSpeechRecognitionModule;
    return m && typeof m.start === 'function' ? m : null;
  } catch {
    return null;
  }
}

// Maps the speech error codes (the same names on web, Android and iOS) to what the shopper sees.
export function voiceErrorState(code?: string): VoiceState {
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'denied';
  if (code === 'no-speech' || code === 'speech-timeout') return 'not-understood';
  if (code === 'aborted') return 'idle';
  return 'error';
}

function isAvailable(): boolean {
  if (webRecognition()) return true;
  const m = nativeModule();
  if (!m) return false;
  try { return m.isRecognitionAvailable ? !!m.isRecognitionAvailable() : true; } catch { return false; }
}

export function useVoiceSearch(onResult: (text: string) => void) {
  const [state, setState] = useState<VoiceState>('idle');
  const [live, setLive] = useState('');
  const [supported] = useState(isAvailable);
  const rec = useRef<any>(null);
  const subs = useRef<{ remove: () => void }[]>([]);
  const heard = useRef('');
  const done = useRef(onResult);
  done.current = onResult;

  const unsubscribe = () => { subs.current.forEach((x) => { try { x.remove(); } catch {} }); subs.current = []; };

  const finish = useCallback(() => {
    rec.current = null;
    unsubscribe();
    const text = heard.current;
    if (text) {
      setState('idle');
      done.current(text);
    } else {
      setState((cur) => (cur === 'listening' ? 'not-understood' : cur));
    }
  }, []);

  const stop = useCallback(() => {
    try { if (rec.current) rec.current.stop(); else nativeModule()?.stop(); } catch {}
  }, []);

  const cancel = useCallback(() => {
    try { if (rec.current) rec.current.abort(); else nativeModule()?.abort(); } catch {}
    rec.current = null;
    unsubscribe();
    heard.current = '';
    setState('idle');
    setLive('');
  }, []);

  const startWeb = (R: any) => {
    try { rec.current?.abort(); } catch {}
    const r = new R();
    r.lang = LANG;
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onresult = (e: any) => {
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      heard.current = text.trim();
      setLive(heard.current);
    };
    r.onerror = (e: any) => setState(voiceErrorState(e?.error));
    r.onend = finish;
    rec.current = r;
    setState('listening');
    try { r.start(); } catch { setState('error'); }
  };

  const startNative = async (m: any) => {
    unsubscribe();
    setState('listening');
    try {
      const perm = await m.requestPermissionsAsync();
      if (!perm?.granted) { setState('denied'); return; }
      subs.current = [
        m.addListener('result', (e: any) => { heard.current = (e?.results?.[0]?.transcript || '').trim(); setLive(heard.current); }),
        m.addListener('error', (e: any) => setState(voiceErrorState(e?.error))),
        m.addListener('end', finish),
      ];
      m.start({ lang: LANG, interimResults: true, continuous: false, maxAlternatives: 1 });
    } catch {
      unsubscribe();
      setState('error');
    }
  };

  const start = useCallback(() => {
    heard.current = '';
    setLive('');
    const R = webRecognition();
    if (R) { startWeb(R); return; }
    const m = nativeModule();
    if (m) startNative(m);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    try { if (rec.current) rec.current.abort(); else if (subs.current.length) nativeModule()?.abort(); } catch {}
    unsubscribe();
  }, []);

  return { supported, state, live, start, stop, cancel };
}
