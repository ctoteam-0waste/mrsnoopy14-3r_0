import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { AppState, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { lightColors, darkColors, ThemeColors } from './colors';
import { activeFestival, Festival, msToNextFestivalChange, refreshFestivalThemes, startFestivalThemes, subscribeFestival } from './festival';
import { syncAppIcon } from './appIcon';

// Theme mode the user picked. 'system' follows the OS setting; 'light'/'dark' force it.
export type ThemeMode = 'light' | 'dark' | 'system';

type ThemeContextValue = {
  mode: ThemeMode;      // the user's choice
  isDark: boolean;      // the resolved theme right now
  colors: ThemeColors;  // the active token set
  setMode: (m: ThemeMode) => void;
  festival: Festival | null; // the festival theme showing now, if any
};

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'system',
  isDark: false,
  colors: lightColors,
  setMode: () => {},
  festival: null,
});

const STORAGE_KEY = 'themeMode';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme(); // 'light' | 'dark' | null
  const [mode, setModeState] = useState<ThemeMode>('system');

  // Restore the saved choice once on mount.
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'system') setModeState(v);
      })
      .catch(() => {});
  }, []);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    AsyncStorage.setItem(STORAGE_KEY, m).catch(() => {});
  }, []);

  // Festival theme from the theme file. Re-renders the app when a theme starts or ends,
  // when the file changes, and when the app comes back to the foreground.
  const [festival, setFestival] = useState<Festival | null>(activeFestival);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      setFestival(activeFestival());
      if (timer) clearTimeout(timer);
      const ms = msToNextFestivalChange();
      timer = ms === null ? undefined : setTimeout(sync, Math.min(ms + 1000, 2147483647));
    };
    const unsub = subscribeFestival(sync);
    startFestivalThemes();
    sync();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') { sync(); refreshFestivalThemes(); }
    });
    return () => { if (timer) clearTimeout(timer); unsub(); sub.remove(); };
  }, []);

  // Home-screen icon follows the festival's "appIcon".
  useEffect(() => { syncAppIcon(festival, AppState.currentState); }, [festival]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { syncAppIcon(activeFestival(), s); });
    return () => sub.remove();
  }, []);

  const isDark = mode === 'system' ? system === 'dark' : mode === 'dark';
  const colors = useMemo(
    () => (isDark ? (festival?.darkColors ? { ...darkColors, ...festival.darkColors } : darkColors) : lightColors),
    [isDark, festival]
  );

  const value = useMemo(
    () => ({ mode, isDark, colors, setMode, festival }),
    [mode, isDark, colors, setMode, festival]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
