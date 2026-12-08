/**
 * The colour scheme a Mateu UI is painted in — one rule for every renderer, pinned by
 * conformance/client/color-scheme.json (libs/mateu colorScheme.ts is the reference):
 *
 *   the user's own choice (the theme toggle; on a phone kept by the app itself)
 *   > the app's DEFAULT scheme (`@App(defaultColorScheme)` → `AppDto.defaultColorScheme`)
 *   > the device's preference.
 *
 * Pure: the React Native theme (ui/MateuTheme.tsx) and the React web renderers' shell
 * (react-renderer/shell/colorScheme.ts) both call it.
 */
export type SchemeName = 'light' | 'dark';

export interface ColorSchemeInput {
  /** The user's stored choice: counts only when 'light' or 'dark'. */
  stored?: unknown;
  /** The app's default (AppDto.defaultColorScheme): 'system', null or anything else = none. */
  appDefault?: unknown;
  /** The device prefers dark. */
  deviceDark?: boolean;
}

export interface ColorSchemeOutcome {
  applied: SchemeName;
  /** Only with no stored choice and no app default does a change of the device's preference repaint. */
  followsDevice: boolean;
  /** What the toggle stores when flipped: the opposite of what is applied. */
  afterToggle: SchemeName;
}

/** 'light' | 'dark', else null (no choice / no default). */
export function schemeOf(value: unknown): SchemeName | null {
  return value === 'light' || value === 'dark' ? value : null;
}

export function colorSchemeChoice({ stored, appDefault, deviceDark }: ColorSchemeInput): ColorSchemeOutcome {
  const choice = schemeOf(stored);
  const byApp = schemeOf(appDefault);
  const applied: SchemeName = choice ?? byApp ?? (deviceDark ? 'dark' : 'light');
  return { applied, followsDevice: !choice && !byApp, afterToggle: applied === 'dark' ? 'light' : 'dark' };
}
