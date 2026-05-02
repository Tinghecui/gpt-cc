import { createTheme, type ThemeOptions, type PaletteMode } from '@mui/material/styles';

export type ThemePreference = 'light' | 'dark' | 'system';

const PRIMARY = '#EC7E5B';

const baseOptions: ThemeOptions = {
  typography: {
    fontFamily:
      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    h1: { fontWeight: 700 },
    h2: { fontWeight: 700 },
    h3: { fontWeight: 600 },
    h4: { fontWeight: 600 },
    h5: { fontWeight: 600 },
    h6: { fontWeight: 600 },
    button: { textTransform: 'none', fontWeight: 500 },
  },
  shape: { borderRadius: 8 },
  components: {
    MuiButton: {
      styleOverrides: {
        root: { textTransform: 'none', borderRadius: 8 },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: { borderRadius: 12 },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' },
      },
    },
  },
};

export function buildTheme(mode: PaletteMode) {
  return createTheme({
    ...baseOptions,
    palette: {
      mode,
      primary: { main: PRIMARY, contrastText: '#ffffff' },
      secondary: { main: '#5B8DEC' },
      ...(mode === 'light'
        ? {
            background: { default: '#FAFAF8', paper: '#FFFFFF' },
            text: { primary: '#1A1A1A', secondary: '#555555' },
          }
        : {
            background: { default: '#0F0F10', paper: '#1A1A1C' },
            text: { primary: '#F5F5F5', secondary: '#B0B0B0' },
          }),
    },
  });
}

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  const v = window.localStorage.getItem('theme');
  if (v === 'light' || v === 'dark' || v === 'system') return v;
  return 'system';
}

export function resolveMode(pref: ThemePreference): PaletteMode {
  if (pref === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'dark';
  }
  return pref;
}

export function setStoredThemePreference(pref: ThemePreference) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem('theme', pref);
}
