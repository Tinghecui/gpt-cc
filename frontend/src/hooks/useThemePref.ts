import { createContext, useContext } from 'react';
import type { PaletteMode } from '@mui/material';
import type { ThemePreference } from '../theme';

interface ThemePrefValue {
  pref: ThemePreference;
  mode: PaletteMode;
  setPref: (pref: ThemePreference) => void;
}

export const ThemePrefContext = createContext<ThemePrefValue>({
  pref: 'system',
  mode: 'dark',
  setPref: () => {},
});

export function useThemePref() {
  return useContext(ThemePrefContext);
}
