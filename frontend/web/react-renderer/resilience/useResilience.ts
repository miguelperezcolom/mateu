import { useEffect, useState } from 'react'
import type { MateuSession } from '@rn/core/MateuSession'
import { connectivity } from '@rn/core/connectivity'
import { delayedBusyOf } from '@rn/core/serverActivity'
import { announceLive } from '@rn/a11y/a11y'
import { trackPressedControls, type BusyDraw } from './pressedControl'
import { busyBarShown, controlShowsWait, holdOwnIndicator, ownIndicatorShown, subscribeOwnIndicators } from './waitIndicators'
import { tx } from '../i18n/texts'
import { connectivityShown, offlineBannerText, subscribeOfflineBannerText } from '../offline/bannerText'
import { rememberedOfflineApps } from '@infra/offline/web/rememberedApps.ts'

/**
 * What a slow or broken connection does, without the drawing (the web renderer's
 * mateu-connectivity-banner, its delayed busy bar and the pressed control marked busy). The
 * decisions are the React Native core's: connectivity (the browser's offline is a hard negative,
 * our own traffic the positive), the session's activity counter with its one delay decision.
 */

/**
 * Marks the pressed control busy while its request runs (call once, at the root): `draw` puts the
 * design system's spinner and the busy label inside it (pressedControl.ts busyOverlay) — pass a
 * stable function (module level).
 */
export function usePressedControls(session: MateuSession, buttons?: string, draw?: BusyDraw): void {
  useEffect(() => trackPressedControls(session.activity, buttons, draw), [session, buttons, draw])
}

/**
 * Whether the "waiting for the server" indicator shows (after the shared delay); announced once per
 * wait. It is the LAST resort (waitIndicators.ts): while a skeleton, the boot loader or the pressed
 * control shows the wait, the bar stays away — one indicator per request.
 */
export function useBusyIndicator(session: MateuSession): boolean {
  const [visible, setVisible] = useState(false)
  const [own, setOwn] = useState(ownIndicatorShown)
  useEffect(() => {
    // a pressed control showing the wait says it itself (its busy label, announced once): no "Loading…"
    const busy = delayedBusyOf(session.activity, () => { if (!controlShowsWait()) announceLive(tx('loading'), false) })
    return busy.subscribe(setVisible)
  }, [session])
  useEffect(() => {
    setOwn(ownIndicatorShown())
    return subscribeOwnIndicators(setOwn)
  }, [])
  return busyBarShown(visible, own)
}

/** Holds the busy bar back while the calling component (a skeleton, the boot loader) is on screen. */
export function useOwnIndicator(shown = true): void {
  useEffect(() => (shown ? holdOwnIndicator() : undefined), [shown])
}

/**
 * How long the strip waits, with no connection, for an app this browser knows works offline to say
 * what it has ("Offline — data from 2 h ago") before it falls back to the plain "No connection": the
 * offline machinery is a lazy chunk, and a page reloaded with no network used to flash the plain text
 * (which is untrue for such an app: changes are kept) for about a second.
 */
export const OFFLINE_TEXT_GRACE_MS = 2500

/** Whether this browser remembers an app that works offline (libs/mateu rememberedApps.ts). */
const remembersAnOfflineApp = (): boolean => Object.keys(rememberedOfflineApps()).length > 0

export interface ConnectivityStatus {
  /** 'offline' while the backend cannot be reached, 'restored' for a moment after, else null (nothing to show). */
  shown: 'offline' | 'restored' | null
  text: string
}

/**
 * The connectivity strip's state, announced to the screen reader. While shown, `<body>` carries
 * `mateu-has-connectivity-banner`, so the strip can push the page down instead of covering its title.
 */
export function useConnectivityStatus(): ConnectivityStatus {
  const [online, setOnline] = useState(connectivity.isOnline)
  const [restored, setRestored] = useState(false)
  // an app that works offline says how old its data is instead (offline/bannerText.ts)
  const [offlineText, setOfflineText] = useState(offlineBannerText)
  useEffect(() => subscribeOfflineBannerText(setOfflineText), [])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = connectivity.subscribe((now: boolean) => {
      setOnline(now)
      if (timer) clearTimeout(timer)
      if (now) {
        announceLive(tx('connectionRestored'), false)
        setRestored(true)
        timer = setTimeout(() => setRestored(false), 4000)
      } else {
        // announced when the strip shows (below): an app that works offline may still be finding its words
        setRestored(false)
      }
    })
    const onOffline = () => connectivity.notePlatform(false)
    const onOnline = () => connectivity.notePlatform(true)
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    return () => {
      off()
      if (timer) clearTimeout(timer)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [])
  // an app this browser knows works offline gets a moment to say what it has (OFFLINE_TEXT_GRACE_MS)
  const [graceOver, setGraceOver] = useState(false)
  const waiting = !online && offlineText === null && !graceOver && remembersAnOfflineApp()
  useEffect(() => {
    if (online) { setGraceOver(false); return }
    if (!waiting) return
    const t = setTimeout(() => setGraceOver(true), OFFLINE_TEXT_GRACE_MS)
    return () => clearTimeout(t)
  }, [online, waiting])
  const shown = connectivityShown(online, restored, offlineText, waiting)
  useEffect(() => {
    if (shown === 'offline') announceLive(offlineBannerText() ?? tx('offlineBanner'), true)
  }, [shown])
  useEffect(() => {
    document.body.classList.toggle('mateu-has-connectivity-banner', shown !== null)
    return () => document.body.classList.remove('mateu-has-connectivity-banner')
  }, [shown])
  return { shown, text: shown === 'offline' ? offlineText ?? tx('offlineBanner') : shown === 'restored' ? tx('connectionRestored') : '' }
}
