import React from 'react'
import { createRoot } from 'react-dom/client'
import { ProgressBar, Spinner } from '@kit'
import type { MateuSession } from '@rn/core/MateuSession'
import { useBusyIndicator, useConnectivityStatus, usePressedControls } from '@mr/resilience/useResilience'
import { busyOverlay } from '@mr/resilience/pressedControl'
import './resilience.css'
import { tx } from '@mr/i18n/texts'

/**
 * The busy button's spinner: the kit's own (Primer's Spinner, the SLDS blueprint's slds-spinner), small,
 * in its own React root inside the pressed control's overlay (pressedControl.ts busyOverlay). Unmounted
 * after the current task: the run may end while React is rendering.
 */
const kitBusyDraw = busyOverlay((host) => {
  const root = createRoot(host)
  root.render(<Spinner size="small" srText={null} />)
  return () => { setTimeout(() => root.unmount(), 0) }
})

/** A slow or broken connection: a thin progress bar on top, the connectivity strip, the pressed control busy (spinner + busy label). */
export function Resilience({ session }: { session: MateuSession }) {
  usePressedControls(session, undefined, kitBusyDraw)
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
      <ProgressBar animated progress={100} barSize="small" aria-hidden="true" />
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
