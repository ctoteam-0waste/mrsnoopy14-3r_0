import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

// Voice search with the device's own speech-to-text (KAR-1231).
// Web: the browser's SpeechRecognition (Chrome, Edge, Safari). The phone apps need a native
// speech module and a new build, so `supported` is false there for now and the mic stays hidden.

export type VoiceState = 'idle' | 'listening' | 'not-understood' | 'denied' | 'error';

function recognitionClass(): any {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useVoiceSearch(onResult: (text: string) => void) {
  const [state, setState] = useState<VoiceState>('idle');
  const [live, setLive] = useState('');
  const rec = useRef<any>(null);
  const heard = useRef('');
  const done = useRef(onResult);
  done.current = onResult;
  const supported = !!recognitionClass();

  const stop = useCallback(() => { try { rec.current?.stop(); } catch {} }, []);
  const cancel = useCallback(() => {
    try { rec.current?.abort(); } catch {}
    rec.current = null;
    setState('idle');
    setLive('');
  }, []);

  const start = useCallback(() => {
    const R = recognitionClass();
    if (!R) return;
    try { rec.current?.abort(); } catch {}
    const r = new R();
    r.lang = 'en-IN';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    heard.current = '';
    setLive('');
    r.onresult = (e: any) => {
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      heard.current = text.trim();
      setLive(heard.current);
    };
    r.onerror = (e: any) => {
      const code = e?.error;
      setState(code === 'not-allowed' || code === 'service-not-allowed' ? 'denied' : code === 'no-speech' ? 'not-understood' : code === 'aborted' ? 'idle' : 'error');
    };
    r.onend = () => {
      rec.current = null;
      const text = heard.current;
      if (text) {
        setState('idle');
        done.current(text);
      } else {
        setState((cur) => (cur === 'listening' ? 'not-understood' : cur));
      }
    };
    rec.current = r;
    setState('listening');
    try { r.start(); } catch { setState('error'); }
  }, []);

  useEffect(() => () => { try { rec.current?.abort(); } catch {} }, []);

  return { supported, state, live, start, stop, cancel };
}
