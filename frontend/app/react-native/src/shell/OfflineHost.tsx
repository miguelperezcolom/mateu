import React, { useEffect, useMemo, useState } from 'react';
import { AppState, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import { TouchableOpacity } from '../ui/Touchable';
import { MateuButton, MIcon, StatusChip } from '../ui/controls';
import { useAppContext } from '../context/AppContext';
import { connectivity } from '../core/connectivity';
import { uiLocale } from '../core/money';
import { askConfirm } from '../ui/ConfirmHost';
import { buttonA11y, headingA11y, modalA11y, announceLive } from '../a11y/a11y';
import { theme, themed } from '../theme';
import { ViewControllerProvider } from '../renderer/MateuViewHost';
import { RecordMergeRenderer } from '../renderer/RecordMergeRenderer';
import { outboxRecoveryTexts } from '../core/offlineQueue';
import type { MateuViewController } from '../core/MateuViewController';
import type { OfflineScreen, OfflineSession, OfflineStatus } from '../offline/offlineSession';
import { recordTitleOf, type LogEntry } from '../shared/offlineEngine';
import { agoText, localizedRefusal, type OfflineTexts } from '../offline/offlineTexts';

/** The session's offline status, live (null: this UI does not work offline). */
function useOffline(): { offline: OfflineSession | null; status: OfflineStatus | null } {
  const { session } = useAppContext();
  const offline = session.offline;
  const [status, setStatus] = useState<OfflineStatus | null>(offline?.status ?? null);
  useEffect(() => (offline ? offline.subscribe(setStatus) : undefined), [offline]);
  return { offline: offline && status?.active ? offline : null, status };
}

/** The indicator's words: synced · syncing · N pending · N need attention. */
export function indicatorText(t: OfflineTexts, s: Pick<OfflineStatus, 'syncing' | 'pending' | 'attention'>): string {
  const parts: string[] = [];
  if (s.syncing) parts.push(t.syncing);
  if (s.pending > 0) parts.push(t.pending(s.pending));
  if (s.attention > 0) parts.push(t.attention(s.attention));
  return parts.length ? parts.join(' · ') : t.synced;
}

/**
 * The UI's offline line, at the top of its content: what the screen on view is offline-wise ("Offline
 * — data from 2 h ago", "Connect once to download the data", "Not synced") and the sync indicator,
 * which opens the Sync screen. Nothing at all for a UI that does not work offline.
 */
export function OfflineBar({ visible = true }: { visible?: boolean }) {
  const { offline, status } = useOffline();
  const [screen, setScreen] = useState<OfflineScreen | null>(null);
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState(connectivity.isOnline);
  useEffect(() => (offline ? offline.subscribeScreen(setScreen) : undefined), [offline]);
  useEffect(() => connectivity.subscribe((now) => {
    setOnline(now);
    if (offline) announceLive(now ? offline.texts.syncing : offline.texts.workingOffline, !now);
  }), [offline]);

  // the sync runs when the UI opens, when the connection comes back and when the app returns to the
  // foreground (a failure retries on its own, 30 s doubling to 10 min — offlineSession.ts)
  useEffect(() => {
    if (!offline) return;
    void offline.sync();
    const offConnectivity = connectivity.subscribe((online) => online && void offline.sync());
    const foreground = AppState.addEventListener?.('change', (state) => state === 'active' && void offline.sync());
    return () => {
      offConnectivity();
      foreground?.remove?.();
    };
  }, [offline]);

  if (!offline || !status || !visible) return null;
  const t = offline.texts;
  const line = offline.screenLine(screen, online) ?? (online ? null : offline.offlineLine() ?? { kind: 'offline' as const, text: t.workingOffline });
  const label = indicatorText(t, status);
  const tone = status.attention > 0 ? 'error' : status.pending > 0 ? 'warning' : null;
  return (
    <>
      <View style={styles.bar} testID="offline-bar">
        <View style={styles.lineText}>
          {!!line && (
            <Text style={[styles.line, line.kind === 'firstUse' && styles.lineStrong]} accessibilityLiveRegion="polite" testID={`offline-${line.kind}`}>
              {line.text}
            </Text>
          )}
          {screen?.notSynced && <StatusChip label={t.notSynced} tone="warning" />}
        </View>
        <TouchableOpacity
          {...buttonA11y({ label: t.indicatorLabel(label) })}
          testID="sync-indicator"
          style={[styles.indicator, tone === 'error' && styles.indicatorError, tone === 'warning' && styles.indicatorWarning]}
          onPress={() => setOpen(true)}
        >
          <MIcon name={status.syncing ? 'sync' : status.attention > 0 ? 'alert-circle-outline' : status.pending > 0 ? 'cloud-upload-outline' : 'cloud-check-outline'} size={16} color={theme.ink} />
          <Text style={styles.indicatorText}>{label}</Text>
        </TouchableOpacity>
      </View>
      {open && <SyncScreen offline={offline} status={status} onClose={() => setOpen(false)} />}
    </>
  );
}

/** What a change's record is called — as its own view titles it (recordTitleOf). */
const recordName = (e: LogEntry, offline: OfflineSession): string =>
  recordTitleOf(offline.packOfDataset(e.dataset) ?? {}, (e.record ?? e.changedFields ?? {}) as Record<string, unknown>, e.key);

/** A refusal in words: the server's message and each field's own (the engine's file texts localized). */
const refusalText = (e: LogEntry, t: OfflineTexts): string => {
  const fields = Object.entries(e.error?.fieldErrors ?? {}).map(([f, m]) => `${f}: ${localizedRefusal(m, t)}`);
  return [localizedRefusal(e.error?.message, t), ...fields].filter(Boolean).join(' · ');
};

const actionLabel = (e: LogEntry): string => {
  const a = (e.action ?? {}) as unknown as Record<string, unknown>;
  return String(a['label'] || a['actionId'] || '');
};

/**
 * The Sync screen (replaces the send-queue list for a UI that works offline): what waits to be sent,
 * in order; what needs the user (a refusal with the server's words → Try again / Edit / Discard; a
 * conflict → Resolve, the RecordMerge built on the device); the data kept per dataset; "Sync now".
 */
function SyncScreen({ offline, status, onClose }: { offline: OfflineSession; status: OfflineStatus; onClose: () => void }) {
  const { session } = useAppContext();
  const t = offline.texts;
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [merge, setMerge] = useState<{ changeId: string; component: Record<string, unknown> } | null>(null);
  useEffect(() => {
    let alive = true;
    void offline.entries().then((e) => alive && setEntries(e));
    return () => {
      alive = false;
    };
  }, [offline, status]);

  const attention = entries.filter((e) => e.status === 'rejected' || e.status === 'conflict' || e.status === 'blocked');
  const pending = entries.filter((e) => e.status === 'pending' || e.status === 'sending');
  const words = outboxRecoveryTexts(uiLocale());

  // the merge's button arrives here as `_offline-resolve` (it never reaches a server)
  const mergeController = useMemo(() => ({
    runAction: async (_actionId: string, parameters?: Record<string, unknown>) => {
      await offline.resolve(parameters ?? {});
      setMerge(null);
      return true;
    },
  }) as unknown as MateuViewController, [offline]);

  const discard = async (e: LogEntry) => {
    if (await askConfirm({ title: t.discard, message: t.discardConfirm, confirmLabel: t.discard, destructive: true })) await offline.discard(e.changeId);
  };
  const editRecord = (e: LogEntry) => {
    const pack = offline.packOfDataset(e.dataset);
    if (!pack) return;
    onClose();
    session.openView({ label: '', route: `/${pack.route.replace(/^\/+|\/+$/g, '')}/${e.key}/edit`, consumedRoute: '', serverSideType: '' });
  };
  const resolve = async (e: LogEntry) => {
    const component = await offline.conflictView(e.changeId);
    if (component) setMerge({ changeId: e.changeId, component });
  };
  const syncNow = async () => {
    const result = await offline.sync();
    if (result) announceLive(indicatorText(t, offline.status), false);
  };

  const describe = (e: LogEntry) => (e.kind === 'action'
    ? `${t.action} · ${actionLabel(e)}`
    : `${e.op === 'create' ? t.opCreate : e.op === 'delete' ? t.opDelete : t.opUpdate} · ${recordName(e, offline)}`);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={merge ? () => setMerge(null) : onClose} {...modalA11y()}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} testID="sync-screen">
          <View style={styles.header}>
            <Text style={styles.title} {...headingA11y(2)}>{t.syncTitle}</Text>
            <MateuButton label={t.syncNow} icon="sync" compact loading={status.syncing} disabled={status.syncing} onPress={() => void syncNow()} />
          </View>
          {merge ? (
            <ScrollView style={styles.list}>
              <ViewControllerProvider value={mergeController}>
                <RecordMergeRenderer metadata={merge.component['metadata'] as Record<string, unknown>} />
              </ViewControllerProvider>
              <MateuButton label={t.close} buttonStyle="tertiary" onPress={() => setMerge(null)} />
            </ScrollView>
          ) : (
            <ScrollView style={styles.list}>
              {status.legacyDamaged && <Text style={styles.warning} accessibilityRole="alert">{words.damaged}</Text>}
              {status.legacyRecovered && (
                <View style={styles.item}>
                  <Text style={styles.itemLabel}>{words.recovered}</Text>
                  <MateuButton label={words.understood} compact onPress={() => offline.acknowledgeRecovery()} />
                </View>
              )}
              {attention.length > 0 && <Text style={styles.section} {...headingA11y(3)}>{t.attentionHeading}</Text>}
              {attention.map((e) => (
                <View key={e.changeId} style={styles.item} testID="sync-attention-item">
                  <Text style={styles.itemLabel}>{describe(e)}</Text>
                  <Text style={styles.itemMeta}>
                    {e.status === 'conflict' ? t.conflict : e.status === 'blocked' ? t.blocked : t.rejected(refusalText(e, t))}
                  </Text>
                  <View style={styles.actions}>
                    {e.status === 'conflict' && <MateuButton label={t.resolve} compact accessibilityLabel={`${t.resolve}: ${describe(e)}`} onPress={() => void resolve(e)} />}
                    {e.status === 'rejected' && <MateuButton label={t.tryAgain} compact accessibilityLabel={`${t.tryAgain}: ${describe(e)}`} onPress={() => void offline.retry(e.changeId)} />}
                    {e.status === 'rejected' && e.kind === 'change' && e.op !== 'delete' && (
                      <MateuButton label={t.edit} compact accessibilityLabel={`${t.edit}: ${describe(e)}`} onPress={() => editRecord(e)} />
                    )}
                    <MateuButton label={t.discard} compact accessibilityLabel={`${t.discard}: ${describe(e)}`} onPress={() => void discard(e)} />
                  </View>
                </View>
              ))}
              <Text style={styles.section} {...headingA11y(3)}>{t.pendingHeading}</Text>
              {pending.length === 0 && <Text style={styles.itemMeta}>{t.nothingPending}</Text>}
              {pending.map((e) => (
                <View key={e.changeId} style={styles.item} testID="sync-pending-item">
                  <Text style={styles.itemLabel}>{describe(e)}</Text>
                  <Text style={styles.itemMeta}>{t.waitingSince(new Date(e.madeAt).toLocaleString(uiLocale()))}</Text>
                  <View style={styles.actions}>
                    <MateuButton label={t.discard} compact accessibilityLabel={`${t.discard}: ${describe(e)}`} onPress={() => void discard(e)} />
                  </View>
                </View>
              ))}
              <Text style={styles.section} {...headingA11y(3)}>{t.datasetsHeading}</Text>
              {status.datasets.filter((d) => d.direction.toLowerCase() !== 'up').map((d) => (
                <View key={d.name} style={styles.item} testID={`sync-dataset-${d.name}`}>
                  <Text style={styles.itemLabel}>{d.name}</Text>
                  <Text style={styles.itemMeta}>
                    {d.lastSyncedAt !== null ? t.readyForOffline(d.records) : t.notDownloaded}
                    {d.lastSyncedAt !== null ? ` · ${t.lastSynced(agoText(t, d.lastSyncedAt))}` : ''}
                  </Text>
                  {d.skipped && (
                    <View style={styles.actions}>
                      <MateuButton
                        label={d.skipped === 'wifiOnly' ? t.downloadWifi : t.downloadOnDemand}
                        compact
                        accessibilityLabel={`${d.skipped === 'wifiOnly' ? t.downloadWifi : t.downloadOnDemand}: ${d.name}`}
                        onPress={() => void offline.download(d.name)}
                      />
                    </View>
                  )}
                </View>
              ))}
            </ScrollView>
          )}
          {!merge && <MateuButton label={t.close} onPress={onClose} />}
        </View>
      </View>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: theme.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
  lineText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  line: { color: theme.ink, fontSize: 14 },
  lineStrong: { fontWeight: '600' },
  indicator: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: '#e3f4e8', minHeight: 28 },
  indicatorWarning: { backgroundColor: '#fff4ce' },
  indicatorError: { backgroundColor: '#fde7e9' },
  indicatorText: { color: '#1a1a1a', fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: theme.surface, borderRadius: 12, padding: 16, maxHeight: '90%', gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: theme.ink, fontSize: 22, fontWeight: '600' },
  section: { color: theme.ink, fontSize: 16, fontWeight: '600', marginTop: 12 },
  list: { flexGrow: 0 },
  item: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, gap: 4 },
  itemLabel: { color: theme.ink, fontSize: 14 },
  itemMeta: { color: theme.muted, fontSize: 12 },
  warning: { color: '#1a1a1a', backgroundColor: '#fde7e9', padding: 8, borderRadius: 6 },
  actions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' },
}));
