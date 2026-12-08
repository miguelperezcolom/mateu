import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { Badge, IconButton, Text as PaperText } from 'react-native-paper';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { MateuButton } from '../ui/controls';
import { buttonA11y, modalA11y } from '../a11y/a11y';
import { theme, themed } from '../theme';
import { SessionContextProvider } from '../context/AppContext';
import { unreadCount } from '../core/inbox';
import { contextChipText, splitHeaderActions, type EmbeddedAppExtras } from '../core/embeddedAppExtras';
import { appScopeOf, headerActionNode, itemConfirmation, menuEntries, runConfirmed, triggerState, type ActionNode } from '../core/actionMenus';
import { ActionSheet, useActionWords } from './ActionMenu';
import type { MateuViewController } from '../core/MateuViewController';
import { ContextSelectors, NotificationBell, type AppContextSelector, type AppMeta } from './AppRenderer';

type Sheet = { kind: 'context' } | { kind: 'inbox' } | null;

/**
 * The shell extras of an app EMBEDDED in a page (a MicroFrontend or an island answering an App),
 * drawn as a compact bar above its content — a phone has no room for a second app header, and the
 * embedded app has no drawer of its own: one chip per app-context selector, up to two header
 * actions (the rest and every menu in a sheet) and the notification bell with its unread badge.
 * The selectors and the inbox are the full-screen app's own pieces, opened in a bottom sheet and
 * talking to the EMBEDDED app's session (its backend, its app state).
 */
export function EmbeddedAppBar({ controller, extras }: { controller: MateuViewController; extras: EmbeddedAppExtras }) {
  const session = controller.session;
  const [sheet, setSheet] = useState<Sheet>(null);
  const [, setRevision] = useState(0);
  // the bell's badge follows the session's inbox (filled once the inbox sheet has loaded it)
  useEffect(() => session.inbox.subscribe(() => setRevision((r) => r + 1)), [session]);

  const appMeta = {
    title: extras.title,
    serverSideType: extras.serverSideType,
    rootRoute: extras.rootRoute,
    homeRoute: extras.homeRoute,
    contextSelectors: extras.contextSelectors as AppContextSelector[],
    notificationsEnabled: extras.notificationsEnabled,
    notificationsSource: extras.notificationsSource,
    notificationsReadSource: extras.notificationsReadSource,
  } as AppMeta;
  // a new context value: the embedded screen rebuilds against it (the app's own remount)
  const reload = () => {
    setSheet(null);
    void controller.navigate(controller.currentRoute, controller.currentConsumedRoute, controller.currentServerSideType);
  };
  const words = useActionWords();
  const [moreOpen, setMoreOpen] = useState(false);
  const scope = appScopeOf(session.appState);
  // a header action: asks its `confirm` first, then runs app-level, or opens its `route`
  const run = (node: ActionNode, confirm: string | null, afterSheet = false) => {
    setSheet(null);
    setMoreOpen(false);
    const go = () => void runConfirmed(confirm, (q) => session.confirmAction(itemConfirmation(q, undefined, words)), () => {
      if (node.actionId) void controller.runAppExtrasAction(node.actionId);
      else if (node.route) session.openView({ label: node.label ?? '', route: node.route, consumedRoute: '', serverSideType: '' });
    });
    if (afterSheet && confirm) setTimeout(go, 400);
    else go();
  };
  const visible = extras.contextActions.filter((a) => triggerState(headerActionNode(a as never), scope).visible);
  const { inline, more } = splitHeaderActions(visible);
  // the rest and every menu: ONE sheet (sections, separators, submenus, disabled reasons)
  const moreEntries = menuEntries(more.map((a) => headerActionNode(a as never)), scope);
  const unread = unreadCount(session.inbox.items());

  return (
    <SessionContextProvider session={session}>
      <View style={styles.bar} accessibilityRole="toolbar" accessibilityLabel={extras.title ? `${extras.title} toolbar` : 'App toolbar'}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.barContent}>
          {extras.contextSelectors.map((selector) => {
            const text = contextChipText(selector, session.appState);
            return (
              <TouchableOpacity key={selector.fieldName} {...buttonA11y({ label: text })} style={styles.chip} onPress={() => setSheet({ kind: 'context' })}>
                <Text style={styles.chipText} numberOfLines={1}>{text}</Text>
                <Text style={styles.chipCaret}>▾</Text>
              </TouchableOpacity>
            );
          })}
          {inline.map((action, i) => {
            const node = headerActionNode(action as never);
            const st = triggerState(node, scope);
            const label = action.label ?? action.actionId ?? '';
            return (
              <MateuButton key={`a${i}`} label={label} buttonStyle="tertiary" disabled={!st.enabled}
                accessibilityLabel={!st.enabled && st.reason ? `${label}, ${st.reason}` : undefined}
                accessibilityHint={st.reason ?? undefined}
                onPress={() => run(node, st.confirm)} />
            );
          })}
          {moreEntries.length > 0 && (
            <IconButton
              icon="dots-horizontal"
              size={20}
              accessibilityLabel={words.moreActions}
              onPress={() => setMoreOpen(true)}
            />
          )}
        </ScrollView>
        {extras.notificationsEnabled && (
          <View>
            <IconButton icon="bell-outline" size={22} accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'} onPress={() => setSheet({ kind: 'inbox' })} />
            {unread > 0 && <Badge size={16} style={styles.badge}>{unread > 99 ? '99+' : unread}</Badge>}
          </View>
        )}
      </View>
      <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <View style={styles.backdrop} {...modalA11y()}>
          <TouchableOpacity {...buttonA11y({ label: 'Close' })} style={styles.dismiss} onPress={() => setSheet(null)} />
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <ScrollView>
              {sheet?.kind === 'context' && (
                <ContextSelectors selectors={extras.contextSelectors as AppContextSelector[]} appMeta={appMeta} onChanged={reload} />
              )}
              {sheet?.kind === 'inbox' && (
                <NotificationBell
                  appMeta={appMeta}
                  onNavigate={(item) => {
                    setSheet(null);
                    void controller.navigate(item.route ?? '', item.consumedRoute ?? '', item.serverSideType ?? '');
                  }}
                />
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <ActionSheet
        visible={moreOpen}
        title={extras.title ?? words.moreActions}
        entries={moreEntries}
        onClose={() => setMoreOpen(false)}
        onPick={(item) => run(item.node, item.confirm, true)}
      />
    </SessionContextProvider>
  );
}

const styles = themed(() => StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider, backgroundColor: theme.surface },
  barContent: { alignItems: 'center', gap: 6, paddingRight: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radiusPill, paddingHorizontal: 12, minHeight: 36, maxWidth: 220 },
  chipText: { color: theme.ink, fontSize: 14 },
  chipCaret: { color: theme.muted, fontSize: 12 },
  badge: { position: 'absolute', top: 4, right: 4 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.32)' },
  dismiss: { flex: 1 },
  sheet: { maxHeight: '75%', backgroundColor: theme.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingBottom: 24 },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: theme.border, marginVertical: 12 },
  sheetTitle: { paddingHorizontal: 20, paddingBottom: 8, color: theme.ink },
  group: { color: theme.muted, fontSize: 12, fontWeight: '600', paddingHorizontal: 20, paddingTop: 10, textTransform: 'uppercase' },
  row: { paddingHorizontal: 20, paddingVertical: 12, minHeight: theme.minTouch, justifyContent: 'center' },
  rowText: { color: theme.ink, fontSize: 16 },
}));
