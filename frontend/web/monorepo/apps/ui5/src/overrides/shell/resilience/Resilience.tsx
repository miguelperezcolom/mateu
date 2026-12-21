import React from 'react'
import { BusyIndicator } from '@ui5/webcomponents-react'
import type { MateuSession } from '@rn/core/MateuSession'
import { useBusyIndicator, useConnectivityStatus, usePressedControls } from '@mr/resilience/useResilience'
import { BUTTONISH, busyOverlay, type BusyDraw } from '@mr/resilience/pressedControl'
import '@mr/views/shell/resilience/resilience.css'
import { tx } from '@mr/i18n/texts'

const PRESSABLE = `${BUTTONISH}, ui5-button, ui5-toolbar-button, ui5-shellbar-item, ui5-menu-item, ui5-li, ui5-link`

/** A plain button's busy state: a small ui5-busy-indicator beside the busy label (pressedControl.ts busyOverlay). */
const plainBusy = busyOverlay((host) => {
  const indicator = document.createElement('ui5-busy-indicator')
  indicator.setAttribute('active', '')
  indicator.setAttribute('size', 'S')
  indicator.setAttribute('delay', '0')
  host.appendChild(indicator)
})

/**
 * The busy button in Fiori: a ui5-button shows its OWN loading state (`loading`, since UI5 2.13 — the
 * busy indicator over its dimmed content, its width kept, aria-busy in its shadow root); UI5 has no
 * busy text on a button, so the busy label is announced (by the view controller), not drawn. A plain
 * button gets the overlay with a ui5-busy-indicator; the other UI5 items (list items, menu items, shell
 * bar items, links) slot whatever is put inside them as content — they keep the pulse.
 */
const ui5BusyDraw: BusyDraw = (el, text) => {
  if (el.localName === 'ui5-button') {
    const button = el as HTMLElement & { loading?: boolean; loadingDelay?: number }
    button.loadingDelay = 0
    button.loading = true
    el.setAttribute('data-mateu-busy', 'own')
    return () => {
      button.loading = false
      el.removeAttribute('data-mateu-busy')
    }
  }
  if (el.localName.startsWith('ui5-')) return () => {}
  return plainBusy(el, text)
}

/** A slow or broken connection in the SAP renderer: a thin progress bar on top, the connectivity strip, the pressed control busy. */
export function Resilience({ session }: { session: MateuSession }) {
  // UI5's buttons are custom elements: the button role lives in their shadow root
  usePressedControls(session, PRESSABLE, ui5BusyDraw)
  return (
    <>
      <BusyBar session={session} />
      <ConnectivityBanner />
    </>
  )
}

function BusyBar({ session }: { session: MateuSession }) {
  if (!useBusyIndicator(session)) return null
  return (
    <div className="mateu-busy-bar" role="progressbar" aria-label={tx('waitingForServer')} aria-busy="true">
      <BusyIndicator active size="S" delay={0} />
    </div>
  )
}

function ConnectivityBanner() {
  const { shown, text } = useConnectivityStatus()
  if (!shown) return null
  return (
    <div className={'mateu-connectivity-banner ' + (shown === 'restored' ? 'is-restored' : 'is-offline')} data-mateu-connectivity={shown}>
      {text}
    </div>
  )
}
