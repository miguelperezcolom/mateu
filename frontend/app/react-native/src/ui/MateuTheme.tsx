/**
 * The renderer's look: Material Design 3 through React Native Paper (MIT), themed FROM the tokens in
 * src/theme.ts so a Paper control and a hand-drawn Mateu component always agree.
 *
 *  - Light / dark: the user's choice (the app's theme toggle, `@App(themeToggle = true)`, kept
 *    for the session) > the app's default scheme (`@App(defaultColorScheme)` →
 *    `AppDto.defaultColorScheme`) > the device (`useColorScheme`) — colorSchemeChoice.ts, pinned
 *    by conformance/client/color-scheme.json.
 *  - The primary colour is the app's accent (`AppDto.accentColor`, `@App(accentColor)`) when the
 *    wire carries a hex one, else a neutral blue (`accentFor` adjusts it until it reads).
 *
 *  - Density: the app's (`AppDto.density`) or, when the app offers the "Compact view" switch
 *    (`AppDto.densityToggle`), the user's choice kept in the device's preferences
 *    (core/density.ts, pinned by conformance/client/density.json) — `applyDensity` tightens the
 *    rhythm tokens (theme.spacing, `dense(...)`).
 *
 * A change re-applies the tokens (`applyTheme`) and re-renders the whole tree from here: the
 * stylesheets built with `themed(...)` rebuild themselves lazily on that render.
 */
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, PaperProvider, type MD3Theme } from 'react-native-paper';
import { DarkTheme as NavDark, DefaultTheme as NavLight, type Theme as NavTheme } from '@react-navigation/native';
import { applyDensity, applyTheme, mix, theme, type Scheme } from '../theme';
import { DENSITY_KEY, effectiveDensity, type Density } from '../core/density';
import { ConfirmHost } from './ConfirmHost';
import { colorSchemeChoice, schemeOf } from './colorSchemeChoice';
import { StepUpHost } from './StepUpHost';

interface ThemeControl {
  dark: boolean;
  /** The app's theme toggle: force a scheme for this session (null = follow the device). */
  setSchemeOverride: (scheme: Scheme | null) => void;
  /** The app's default scheme (`AppDto.defaultColorScheme`): applies while the user has not chosen. */
  setAppDefault: (scheme: string | null | undefined) => void;
  /** The app's accent colour (`AppDto.accentColor`); null/invalid = the default blue. */
  setAccent: (accent: string | null | undefined) => void;
  /** The density that applies (core/density.ts). */
  compact: boolean;
  /** The app's density and whether it offers the "Compact view" switch (`AppDto.density` / `densityToggle`). */
  setAppDensity: (density: unknown, toggle: unknown) => void;
  /** Whether the app offers the switch. */
  densityToggle: boolean;
  /** The user's choice (kept in the device's preferences). */
  setDensityChoice: (density: Density) => void;
}

const ThemeControlContext = createContext<ThemeControl>({
  dark: false, setSchemeOverride: () => {}, setAppDefault: () => {}, setAccent: () => {},
  compact: false, setAppDensity: () => {}, densityToggle: false, setDensityChoice: () => {},
});

export const useThemeControl = (): ThemeControl => useContext(ThemeControlContext);

/** The Paper (MD3) theme of the current tokens. */
export function paperTheme(): MD3Theme {
  const base = theme.scheme === 'dark' ? MD3DarkTheme : MD3LightTheme;
  const tint = (w: number) => mix(theme.surface, theme.primary, w);
  return {
    ...base,
    roundness: 4,
    colors: {
      ...base.colors,
      primary: theme.primary,
      onPrimary: theme.onPrimary,
      primaryContainer: theme.primaryContainer,
      onPrimaryContainer: theme.onPrimaryContainer,
      // secondary = the accent's container: active drawer item, tonal buttons, selected segments
      secondary: theme.muted,
      secondaryContainer: theme.primaryContainer,
      onSecondaryContainer: theme.onPrimaryContainer,
      background: theme.background,
      onBackground: theme.ink,
      surface: theme.surface,
      onSurface: theme.ink,
      surfaceVariant: theme.scheme === 'dark' ? '#2A2C31' : '#ECEEF2',
      onSurfaceVariant: theme.muted,
      outline: theme.scheme === 'dark' ? '#8D9199' : '#73777F',
      outlineVariant: theme.border,
      // the roles a Snackbar, a chip or a disabled control read: left alone they stay Paper's purple
      onSecondary: theme.surface,
      tertiary: theme.primary,
      onTertiary: theme.onPrimary,
      tertiaryContainer: theme.primaryContainer,
      onTertiaryContainer: theme.onPrimaryContainer,
      inverseSurface: theme.scheme === 'dark' ? '#E4E5E9' : '#2E3036',
      inverseOnSurface: theme.scheme === 'dark' ? '#2E3036' : '#F1F2F4',
      inversePrimary: theme.scheme === 'dark' ? mix(theme.primary, '#000000', 0.25) : mix(theme.primary, '#FFFFFF', 0.55),
      error: theme.danger,
      onError: theme.onFill,
      errorContainer: theme.dangerBg,
      onErrorContainer: theme.danger,
      elevation: {
        level0: 'transparent',
        level1: tint(0.05),
        level2: tint(0.08),
        level3: tint(0.11),
        level4: tint(0.12),
        level5: tint(0.14),
      },
    },
  };
}

/** React Navigation's theme of the current tokens (screen backgrounds, borders, native headers). */
export function navigationTheme(): NavTheme {
  const base = theme.scheme === 'dark' ? NavDark : NavLight;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: theme.primary,
      background: theme.background,
      card: theme.surface,
      text: theme.ink,
      border: theme.divider,
      notification: theme.danger,
    },
  };
}

export function MateuThemeProvider({ children }: { children: () => React.ReactNode }) {
  const system = useColorScheme();
  const [override, setSchemeOverride] = useState<Scheme | null>(null);
  const [appDefault, setAppDefaultState] = useState<Scheme | null>(null);
  const [accent, setAccentState] = useState<string | null>(null);
  const scheme: Scheme = colorSchemeChoice({ stored: override, appDefault, deviceDark: system === 'dark' }).applied;
  const [appDensity, setAppDensityState] = useState<{ density: unknown; toggle: boolean }>({ density: null, toggle: false });
  const [storedDensity, setStoredDensity] = useState<string | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(DENSITY_KEY).then(setStoredDensity).catch(() => undefined);
  }, []);
  const density = effectiveDensity(appDensity.density, appDensity.toggle, storedDensity);

  // applied DURING render, before any child reads a token: the whole subtree re-renders below
  const paper = useMemo(() => {
    applyDensity(density);
    applyTheme(scheme, accent);
    return paperTheme();
  }, [scheme, accent, density]);

  const control = useMemo<ThemeControl>(
    () => ({
      dark: scheme === 'dark',
      setSchemeOverride,
      setAppDefault: (d) => setAppDefaultState(schemeOf(d)),
      setAccent: (a) => setAccentState(a && /^#[0-9a-f]{3,8}$/i.test(a.trim()) ? a.trim() : null),
      compact: density === 'compact',
      densityToggle: appDensity.toggle,
      setAppDensity: (d, t) =>
        setAppDensityState((prev) => (prev.density === d && prev.toggle === (t === true) ? prev : { density: d, toggle: t === true })),
      setDensityChoice: (d) => {
        setStoredDensity(d);
        AsyncStorage.setItem(DENSITY_KEY, d).catch(() => undefined);
      },
    }),
    [scheme, density, appDensity.toggle],
  );

  return (
    <ThemeControlContext.Provider value={control}>
      <PaperProvider theme={paper}>{children()}<ConfirmHost /><StepUpHost /></PaperProvider>
    </ThemeControlContext.Provider>
  );
}
