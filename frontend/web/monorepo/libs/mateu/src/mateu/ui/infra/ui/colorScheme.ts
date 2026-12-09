/**
 * The colour scheme a page is painted in (corpus conformance/client/color-scheme.json — this
 * module is its reference): the user's own choice (the theme toggle, localStorage['mateu-theme'])
 * > the app's DEFAULT scheme (AppDto.defaultColorScheme / <meta name="mateu-color-scheme">) > the
 * device's preference. apps/vaadin/public/assets/mateu-theme.js applies the same rule before the
 * first paint — keep the two in step.
 *
 * Pure: no DOM.
 */
export type ColorScheme = 'light' | 'dark'

/** The localStorage key of the user's choice. */
export const THEME_STORAGE_KEY = 'mateu-theme'
/** The meta tag a served page carries the app's default scheme in. */
export const COLOR_SCHEME_META = 'mateu-color-scheme'

/** 'light' / 'dark', else undefined (no choice / no default — 'system' included). */
export function schemeOf(value: unknown): ColorScheme | undefined {
    return value === 'light' || value === 'dark' ? value : undefined
}

export interface ColorSchemeInputs {
    /** localStorage['mateu-theme'] as read */
    stored?: unknown
    /** the app's default (AppDto.defaultColorScheme / the meta tag) */
    appDefault?: unknown
    /** the device prefers dark (prefers-color-scheme: dark) */
    deviceDark?: boolean
}

/** The scheme to paint. */
export function appliedScheme({ stored, appDefault, deviceDark }: ColorSchemeInputs): ColorScheme {
    return schemeOf(stored) ?? schemeOf(appDefault) ?? (deviceDark ? 'dark' : 'light')
}

/** True when only the device decides: a change of its preference repaints the page. */
export function followsDevice({ stored, appDefault }: ColorSchemeInputs): boolean {
    return schemeOf(stored) === undefined && schemeOf(appDefault) === undefined
}

/** What flipping the toggle stores: the opposite of what is applied. */
export function afterToggle(inputs: ColorSchemeInputs): ColorScheme {
    return appliedScheme(inputs) === 'dark' ? 'light' : 'dark'
}
