import { useCallback, useEffect, useState } from 'react'
import { colorSchemeChoice, pageColorScheme, schemeOf, storedChoice, THEME_KEY, type ColorChoice, type SchemeName } from './colorScheme'

export { THEME_KEY, type ColorChoice } from './colorScheme'

function osPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

export interface ColorControl {
  /** What is on screen now (auto resolved against the OS). */
  resolved: 'light' | 'dark'
  /** 'auto' only while the OS decides (no choice, no app default). */
  choice: ColorChoice
  /** The app offers a toggle (@App(themeToggle)): only then does a stored choice apply. */
  setToggleOffered: (offered: boolean) => void
  /** The app's default scheme (AppDto.defaultColorScheme): applies while the user has not chosen. */
  setAppDefault: (scheme: unknown) => void
  toggle: () => void
}

/**
 * The colour scheme the app asks for. Until the app says whether it offers a toggle the stored
 * choice paints (no flash on reload); an app without a toggle ignores a stored choice. The renderer
 * hands `choice` to its design system's theme and mirrors it on <html>.
 */
export function useColorScheme(): ColorControl {
  const [stored, setStored] = useState<SchemeName | null>(storedChoice)
  const [offered, setOffered] = useState<boolean | null>(null)
  const [appDefault, setAppDefaultState] = useState<SchemeName | null>(() => pageColorScheme())
  const [osDark, setOsDark] = useState(osPrefersDark)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => setOsDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const outcome = colorSchemeChoice({ stored: offered === false ? null : stored, appDefault, deviceDark: osDark })
  const resolved = outcome.applied
  const choice: ColorChoice = outcome.followsDevice ? 'auto' : outcome.applied

  const toggle = useCallback(() => {
    const next = outcome.afterToggle
    try { window.localStorage.setItem(THEME_KEY, next) } catch { /* this page only */ }
    setStored(next)
  }, [outcome.afterToggle])

  const setAppDefault = useCallback((scheme: unknown) => setAppDefaultState(schemeOf(scheme)), [])

  return { resolved, choice, setToggleOffered: setOffered, setAppDefault, toggle }
}
