// relative: node's test runner reads it too (the rule is React Native's, one module for both)
import { colorSchemeChoice, schemeOf, type SchemeName } from '../../../app/react-native/src/ui/colorSchemeChoice.ts'

/**
 * The colour scheme of the React web renderers (Primer, UI5): one rule with every Mateu renderer,
 * pinned by conformance/client/color-scheme.json —
 *
 *   the user's choice (the theme toggle, localStorage['mateu-theme'], like the web renderer)
 *   > the app's DEFAULT scheme (`@App(defaultColorScheme)`: `<meta name="mateu-color-scheme">` on
 *     the served page, read at boot so the first paint is already right, then
 *     `AppDto.defaultColorScheme`)
 *   > the OS preference.
 *
 * Pure (node's test runner reads it): the React hook that applies it is useColorScheme.ts.
 *
 * The Salesforce (SLDS) renderer is LIGHT ONLY and does not use this (its theme.tsx override paints
 * light whatever the app default, the stored choice or the OS say).
 */
export const THEME_KEY = 'mateu-theme'

export type ColorChoice = 'light' | 'dark' | 'auto'

export { colorSchemeChoice, schemeOf, type SchemeName }

/** The user's stored choice (null: none, or unreadable). */
export function storedChoice(): SchemeName | null {
  try {
    return schemeOf(window.localStorage.getItem(THEME_KEY))
  } catch {
    return null
  }
}

/** The served page's `<meta name="mateu-color-scheme" content="light|dark">` (null: none / 'system'). */
export function pageColorScheme(doc: Pick<Document, 'querySelector'> | undefined = typeof document === 'undefined' ? undefined : document): SchemeName | null {
  return schemeOf(doc?.querySelector('meta[name="mateu-color-scheme"]')?.getAttribute('content')?.trim())
}
