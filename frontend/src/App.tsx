import { useEffect, useMemo, useState, useCallback } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import {
  buildTheme,
  getStoredThemePreference,
  resolveMode,
  setStoredThemePreference,
  type ThemePreference,
} from './theme';
import AppRouter from './router';
import { ThemePrefContext } from './hooks/useThemePref';

export default function App() {
  const [pref, setPrefState] = useState<ThemePreference>(() => getStoredThemePreference());
  const [mode, setMode] = useState(() => resolveMode(getStoredThemePreference()));

  // Track system theme changes when pref === 'system'
  useEffect(() => {
    if (pref !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => setMode(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [pref]);

  const setPref = useCallback((next: ThemePreference) => {
    setPrefState(next);
    setStoredThemePreference(next);
    setMode(resolveMode(next));
  }, []);

  const theme = useMemo(() => buildTheme(mode), [mode]);

  const ctx = useMemo(() => ({ pref, mode, setPref }), [pref, mode, setPref]);

  return (
    <ThemePrefContext.Provider value={ctx}>
      <ThemeProvider theme={theme}>
        <AppRouter />
      </ThemeProvider>
    </ThemePrefContext.Provider>
  );
}
