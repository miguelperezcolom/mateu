/**
 * App-wide density (`@App(density)` → `AppDto.density`, `@App(densityToggle)` → `AppDto.densityToggle`)
 * — the phone's port of the web rule, held to conformance/client/density.json: the user's stored
 * choice applies only when the app offers the switch and it is `compact` or `default`; otherwise the
 * app's (`compact` when it declares it, else `default`). Without the switch a stored choice is
 * ignored. On the phone the choice is kept in the device's preferences (key {@link DENSITY_KEY}); on
 * the web (the React renderers) in `localStorage['mateu-density']`, shared by every web renderer.
 */
export type Density = 'compact' | 'default';

/** Where the user's choice is kept: localStorage on the web, the device's preferences on the phone. */
export const DENSITY_KEY = 'mateu-density';

const isDensity = (v: unknown): v is Density => v === 'compact' || v === 'default';

/** The density that applies. */
export function effectiveDensity(appDensity: unknown, densityToggle: unknown, stored: unknown): Density {
  if (densityToggle === true && isDensity(stored)) return stored;
  // dense is for a desk and a mouse: a touch screen draws it compact
  return appDensity === 'compact' || appDensity === 'dense' ? 'compact' : 'default';
}

/** The app's two density members, read off its metadata (AppDto). */
export function appDensityOf(meta: { density?: unknown; densityToggle?: unknown } | null | undefined): {
  density: Density;
  toggle: boolean;
} {
  return { density: meta?.density === 'compact' || meta?.density === 'dense' ? 'compact' : 'default', toggle: meta?.densityToggle === true };
}
