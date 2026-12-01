import React, { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, Dialog, Heading, Label, Text } from '@kit'
import { AlertIcon, CheckCircleIcon, SyncIcon, UploadIcon } from '@kit/icons'
import type { MateuSession } from '@rn/core/MateuSession'
import type { MateuViewController } from '@rn/core/MateuViewController'
import { connectivity } from '@rn/core/connectivity'
import { uiLocale } from '@rn/core/money'
import { outboxRecoveryTexts } from '@rn/core/offlineQueue'
import { announceLive } from '@rn/a11y/a11y'

/** Without leading/trailing slashes — a loop, not a regex (CodeQL: polynomial on runs of `/`). */
function trimSlashes(s: string): string {
  let a = 0
  let b = s.length
  while (a < b && s[a] === '/') a++
  while (b > a && s[b - 1] === '/') b--
  return s.slice(a, b)
}
import type { OfflineScreen, OfflineSession, OfflineStatus } from '@infra/offline/offlineSession.ts'
import { recordTitleOf, type LogEntry } from '@infra/offline/engine.ts'
import { agoText, localizedRefusal, type OfflineTexts } from '@infra/offline/offlineTexts.ts'
import { ControllerProvider } from '@mr/render/ViewHost'
import { RecordMerge } from '@mr/views/render/catalogue/visual/boards'
import { setOfflineBannerText } from '@mr/offline/bannerText'
import './offline.css'

/**
 * The offline UI of the React renderers (a chunk of its own: only an app that works offline loads
 * it), drawn with the renderer's kit — so it is Primer's, Fiori's or Lightning's own buttons, labels
 * and dialog. The React Native renderer's OfflineHost, for the browser:
 *  - the SYNC INDICATOR in the app header (synced · syncing · N pending · N need attention), which
 *    opens the Sync panel;
 *  - the OFFLINE LINE under the header: what the screen on view is offline-wise ("Connect once to
 *    download the data", "Data from 2 h ago", "Not synced"); while there is no connection the
 *    connectivity strip says it instead (offline/bannerText.ts);
 *  - the SYNC PANEL: what waits to be sent, in order; what needs the user (a refusal with the
 *    server's words → Try again / Edit / Discard; a conflict → Resolve, the RecordMerge built on the
 *    device); the data kept per dataset; Sync now.
 */

/** The session's offline status, live (null: the UI does not work offline). */
function useOffline(session: MateuSession): { offline: OfflineSession | null; status: OfflineStatus | null } {
  const offline = session.offline
  const [status, setStatus] = useState<OfflineStatus | null>(offline?.status ?? null)
  useEffect(() => (offline ? offline.subscribe(setStatus) : undefined), [offline])
  return { offline: offline && status?.active ? offline : null, status }
}

function useOnline(): boolean {
  const [online, setOnline] = useState(connectivity.isOnline)
  useEffect(() => connectivity.subscribe(setOnline), [])
  return online
}

/** The indicator's words: synced · syncing · N pending · N need attention. */
export function indicatorText(t: OfflineTexts, s: Pick<OfflineStatus, 'syncing' | 'pending' | 'attention'>): string {
  const parts: string[] = []
  if (s.syncing) parts.push(t.syncing)
  if (s.pending > 0) parts.push(t.pending(s.pending))
  if (s.attention > 0) parts.push(t.attention(s.attention))
  return parts.length ? parts.join(' · ') : t.synced
}

/** The sync indicator: one header control of the shell, opening the Sync panel. */
export function SyncIndicator({ session }: { session: MateuSession }) {
  const { offline, status } = useOffline(session)
  const [open, setOpen] = useState(false)
  if (!offline || !status) return null
  const t = offline.texts
  const label = indicatorText(t, status)
  const icon = status.syncing ? SyncIcon : status.attention > 0 ? AlertIcon : status.pending > 0 ? UploadIcon : CheckCircleIcon
  const tone = status.attention > 0 ? 'attention' : status.pending > 0 ? 'pending' : 'synced'
  return (
    <span className={`mateu-sync-indicator mateu-sync-indicator--${tone}`} data-mateu-sync-indicator={tone} data-testid="sync-indicator">
      <Button size="small" variant="invisible" leadingVisual={icon} aria-label={t.indicatorLabel(label)} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
      </Button>
      {/* out of the header: a shell bar may fold its content items away (SAP's overflow) */}
      {open && createPortal(<SyncPanel session={session} offline={offline} status={status} onClose={() => setOpen(false)} />, document.body)}
    </span>
  )
}

/**
 * The offline line under the header (and the connectivity strip's words while there is no
 * connection). Nothing while online and the screen is plain online data.
 */
export function OfflineLine({ session }: { session: MateuSession }) {
  const { offline } = useOffline(session)
  const online = useOnline()
  const [screen, setScreen] = useState<OfflineScreen | null>(null)
  useEffect(() => (offline ? offline.subscribeScreen(setScreen) : undefined), [offline])
  useEffect(() => {
    if (offline) announceLive(online ? offline.texts.syncing : offline.texts.workingOffline, !online)
  }, [offline, online])
  const t = offline?.texts
  const line = offline ? offline.screenLine(screen, online) ?? (online ? null : offline.offlineLine() ?? { kind: 'stale' as const, text: t!.workingOffline }) : null
  // offline, the connectivity strip says it (one place, not two)
  const banner = !offline || online ? null : [line?.text, screen?.notSynced ? t!.notSynced : null].filter(Boolean).join(' · ') || null
  useEffect(() => {
    setOfflineBannerText(banner)
  }, [banner])
  useEffect(() => () => setOfflineBannerText(null), [])
  if (!offline || !t || !online || (!line && !screen?.notSynced)) return null
  return (
    <div className="mateu-offline-line" data-mateu-offline-line={line?.kind ?? 'notSynced'}>
      {line && <Text size="small" weight={line.kind === 'firstUse' ? 'semibold' : undefined}>{line.text}</Text>}
      {screen?.notSynced && <Label variant="attention" size="small">{t.notSynced}</Label>}
    </div>
  )
}

/** What a change's record is called — as its own view titles it (recordTitleOf). */
const recordName = (e: LogEntry, offline: OfflineSession): string =>
  recordTitleOf(offline.packOfDataset(e.dataset) ?? {}, (e.record ?? e.changedFields ?? {}) as Record<string, unknown>, e.key)

/** A refusal in words: the server's message and each field's own. */
const refusalText = (e: LogEntry, t: OfflineTexts): string => {
  const fields = Object.entries(e.error?.fieldErrors ?? {}).map(([f, m]) => `${f}: ${localizedRefusal(m, t)}`)
  return [localizedRefusal(e.error?.message, t), ...fields].filter(Boolean).join(' · ')
}

const actionLabel = (e: LogEntry): string => {
  const a = (e.action ?? {}) as unknown as Record<string, unknown>
  return String(a['label'] || a['actionId'] || '')
}

/** The Sync panel, in the kit's dialog. */
function SyncPanel({ session, offline, status, onClose }: { session: MateuSession; offline: OfflineSession; status: OfflineStatus; onClose: () => void }) {
  const t = offline.texts
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [merge, setMerge] = useState<{ changeId: string; component: Record<string, unknown> } | null>(null)
  useEffect(() => {
    let alive = true
    void offline.entries().then((e) => { if (alive) setEntries(e) })
    return () => { alive = false }
  }, [offline, status])

  const attention = entries.filter((e) => e.status === 'rejected' || e.status === 'conflict' || e.status === 'blocked')
  const pending = entries.filter((e) => e.status === 'pending' || e.status === 'sending')
  const words = outboxRecoveryTexts(uiLocale())

  // the merge's button arrives here as `_offline-resolve` (it never reaches a server)
  const mergeController = useMemo(() => ({
    runAction: async (_actionId: string, parameters?: Record<string, unknown>) => {
      await offline.resolve(parameters ?? {})
      setMerge(null)
      return true
    },
  }) as unknown as MateuViewController, [offline])

  const discard = async (e: LogEntry) => {
    const sure = await session.confirmAction({ header: t.discard, message: t.discardConfirm, confirmationText: t.discard, denialText: t.close, destructive: true } as never)
    if (sure) await offline.discard(e.changeId)
  }
  const editRecord = (e: LogEntry) => {
    const pack = offline.packOfDataset(e.dataset)
    if (!pack) return
    onClose()
    session.openView({ label: '', route: `/${trimSlashes(pack.route)}/${e.key}/edit`, consumedRoute: '', serverSideType: '' } as never)
  }
  const resolve = async (e: LogEntry) => {
    const component = await offline.conflictView(e.changeId)
    if (component) setMerge({ changeId: e.changeId, component })
  }
  const syncNow = async () => {
    const result = await offline.sync()
    if (result) announceLive(indicatorText(t, offline.status), false)
  }
  const describe = (e: LogEntry) => (e.kind === 'action'
    ? `${t.action} · ${actionLabel(e)}`
    : `${e.op === 'create' ? t.opCreate : e.op === 'delete' ? t.opDelete : t.opUpdate} · ${recordName(e, offline)}`)

  return (
    <Dialog title={t.syncTitle} onClose={merge ? () => setMerge(null) : onClose} width="large"
      footerButtons={merge
        ? [{ content: t.close, onClick: () => setMerge(null) }]
        : [{ content: t.syncNow, disabled: status.syncing, onClick: () => void syncNow() }, { content: t.close, buttonType: 'primary' as const, onClick: onClose }]}>
      <div className="mateu-sync-panel" data-testid="sync-screen">
        {merge ? (
          <ControllerProvider value={mergeController}>
            <RecordMerge component={merge.component} metadata={(merge.component['metadata'] as Record<string, unknown>) ?? {}} state={{}} />
          </ControllerProvider>
        ) : (
          <>
            {status.legacyDamaged && <Text as="p" className="mateu-sync-warning" role="alert">{words.damaged}</Text>}
            {status.legacyRecovered && (
              <div className="mateu-sync-item">
                <Text>{words.recovered}</Text>
                <div className="mateu-sync-actions"><Button size="small" onClick={() => offline.acknowledgeRecovery()}>{words.understood}</Button></div>
              </div>
            )}
            {attention.length > 0 && <Heading as="h3" variant="small">{t.attentionHeading}</Heading>}
            {attention.map((e) => (
              <div key={e.changeId} className="mateu-sync-item" data-mateu-sync-item="attention">
                <Text>{describe(e)}</Text>
                <Text size="small" className="mateu-sync-meta">
                  {e.status === 'conflict' ? t.conflict : e.status === 'blocked' ? t.blocked : t.rejected(refusalText(e, t))}
                </Text>
                <div className="mateu-sync-actions">
                  {e.status === 'conflict' && <Button size="small" variant="primary" aria-label={`${t.resolve}: ${describe(e)}`} onClick={() => void resolve(e)}>{t.resolve}</Button>}
                  {e.status === 'rejected' && <Button size="small" aria-label={`${t.tryAgain}: ${describe(e)}`} onClick={() => void offline.retry(e.changeId)}>{t.tryAgain}</Button>}
                  {e.status === 'rejected' && e.kind === 'change' && e.op !== 'delete' && (
                    <Button size="small" aria-label={`${t.edit}: ${describe(e)}`} onClick={() => editRecord(e)}>{t.edit}</Button>
                  )}
                  <Button size="small" variant="danger" aria-label={`${t.discard}: ${describe(e)}`} onClick={() => void discard(e)}>{t.discard}</Button>
                </div>
              </div>
            ))}
            <Heading as="h3" variant="small">{t.pendingHeading}</Heading>
            {pending.length === 0 && <Text as="p" size="small" className="mateu-sync-meta">{t.nothingPending}</Text>}
            {pending.map((e) => (
              <div key={e.changeId} className="mateu-sync-item" data-mateu-sync-item="pending">
                <Text>{describe(e)}</Text>
                <Text size="small" className="mateu-sync-meta">{t.waitingSince(new Date(e.madeAt).toLocaleString(uiLocale()))}</Text>
                <div className="mateu-sync-actions">
                  <Button size="small" variant="danger" aria-label={`${t.discard}: ${describe(e)}`} onClick={() => void discard(e)}>{t.discard}</Button>
                </div>
              </div>
            ))}
            <Heading as="h3" variant="small">{t.datasetsHeading}</Heading>
            {status.datasets.filter((d) => d.direction.toLowerCase() !== 'up').map((d) => (
              <div key={d.name} className="mateu-sync-item" data-mateu-sync-dataset={d.name}>
                <Text>{d.name}</Text>
                <Text size="small" className="mateu-sync-meta">
                  {d.lastSyncedAt !== null ? t.readyForOffline(d.records) : t.notDownloaded}
                  {d.lastSyncedAt !== null ? ` · ${t.lastSynced(agoText(t, d.lastSyncedAt))}` : ''}
                </Text>
                {d.skipped && (
                  <div className="mateu-sync-actions">
                    <Button size="small" aria-label={`${d.skipped === 'wifiOnly' ? t.downloadWifi : t.downloadOnDemand}: ${d.name}`} onClick={() => void offline.download(d.name)}>
                      {d.skipped === 'wifiOnly' ? t.downloadWifi : t.downloadOnDemand}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </Dialog>
  )
}
