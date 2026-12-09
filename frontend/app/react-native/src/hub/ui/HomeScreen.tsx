import { offlineTexts } from '../../offline/offlineTexts';
import { hubLang } from '../compat';
import React, { useMemo, useState } from 'react';
import { FlatList, Modal, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../ui/Touchable';
import { Appbar, Divider, FAB, Icon, IconButton, List, Searchbar, TouchableRipple } from 'react-native-paper';
import { Text } from '../../ui/Text';
import { headingA11y, modalA11y } from '../../a11y/a11y';
import { theme, themed } from '../../theme';
import { domainOf } from '../links';
import { searchEntries, type HubEntry } from '../uiStore';
import { HubBar, PrimaryButton, SecondaryButton, UiIcon, hubStyles } from './common';

interface Props {
  entries: HubEntry[];
  openIds: string[];
  /** Changes waiting in each UI's offline send queue, by entry id. */
  pending?: Record<string, number>;
  /** offline changes that need the user (a refusal, a conflict) */
  attention?: Record<string, number>;
  onOpen: (entry: HubEntry) => void;
  onAdd: (mode: 'scan' | 'type') => void;
  onAddDemo: () => void;
  onRemove: (entry: HubEntry) => void;
  onMove: (entry: HubEntry, delta: number) => void;
  onExport: () => void;
  onAbout: () => void;
  /** A line above the list when the stored list could not be read (uiStore ListHealth). */
  notice?: string;
}

/**
 * "My UIs", laid out like an authenticator app in Material 3: a top app bar (export / edit actions), the list of UIs, and a "+" FAB that offers "Scan a QR code" / "Type an address".
 * Each row's actions (remove, reorder) are one tap away — its "⋮" button or a long press open them in a bottom sheet — besides the
 * edit mode, which shows them on every row at once.
 */
export function HomeScreen({ entries, openIds, pending, attention, onOpen, onAdd, onAddDemo, onRemove, onMove, onExport, onAbout, notice }: Props) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [actionsFor, setActionsFor] = useState<HubEntry | null>(null);
  const shown = useMemo(() => searchEntries(entries, query), [entries, query]);

  return (
    <View style={hubStyles.screen}>
      <HubBar title={editing ? 'Edit list' : 'My UIs'} onNavigate={editing ? () => setEditing(false) : undefined} navigateIcon="check" navigateLabel="Done editing">
        {entries.length > 0 && !editing && (
          <>
            <Appbar.Action icon="qrcode" onPress={onExport} accessibilityLabel="Export my UIs" />
            <Appbar.Action icon="pencil-outline" onPress={() => setEditing(true)} accessibilityLabel="Edit list" />
          </>
        )}
        {!editing && <Appbar.Action icon="information-outline" onPress={onAbout} accessibilityLabel="About Mateu" />}
      </HubBar>

      {!!notice && (
        <Text style={styles.notice} accessibilityRole="alert">{notice}</Text>
      )}

      {entries.length === 0 ? (
        <View style={hubStyles.centered}>
          <View style={styles.emptyIcon}>
            <Icon source="apps" size={40} color={theme.onPrimaryContainer} />
          </View>
          <Text style={hubStyles.title} {...headingA11y(2)}>No UIs yet</Text>
          <Text style={hubStyles.text}>
            Add a Mateu UI by scanning its QR code — usually shown in the app's web version under "Open on mobile" — or by typing its address.
          </Text>
          <PrimaryButton label="Scan a QR code" icon="qrcode-scan" onPress={() => onAdd('scan')} style={styles.emptyButton} />
          <SecondaryButton label="Type an address" icon="keyboard-outline" onPress={() => onAdd('type')} />
          <SecondaryButton label="Try a demo" a11yLabel="Add the demo UI" onPress={onAddDemo} />
        </View>
      ) : (
        <>
          {entries.length > 3 && !editing && (
            <Searchbar
              placeholder="Search your UIs"
              accessibilityLabel="Search your UIs"
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
              mode="bar"
              style={styles.search}
            />
          )}
          <FlatList
            data={shown}
            keyExtractor={(e) => e.id}
            contentContainerStyle={styles.list}
            ItemSeparatorComponent={() => <Divider style={styles.divider} />}
            ListEmptyComponent={<Text style={[hubStyles.text, styles.noMatch]}>No UI matches "{query}".</Text>}
            renderItem={({ item, index }) => (
              <EntryRow
                entry={item}
                running={openIds.includes(item.id)}
                pending={pending?.[item.id] ?? 0}
                attention={attention?.[item.id] ?? 0}
                editing={editing && !query}
                first={index === 0}
                last={index === shown.length - 1}
                onOpen={() => onOpen(item)}
                onRemove={() => onRemove(item)}
                onMove={(d) => onMove(item, d)}
                onMore={() => setActionsFor(item)}
              />
            )}
          />
          {!editing && (
            <FAB icon="plus" style={styles.fab} onPress={() => setFabOpen(true)} accessibilityLabel="Add a UI" />
          )}
          <EntrySheet
            entry={actionsFor}
            // reordering a filtered list would move it among rows the user cannot see
            canMoveUp={!query && !!actionsFor && entries.indexOf(actionsFor) > 0}
            canMoveDown={!query && !!actionsFor && entries.indexOf(actionsFor) < entries.length - 1}
            onClose={() => setActionsFor(null)}
            onPick={(action) => {
              const entry = actionsFor;
              setActionsFor(null);
              if (!entry) return;
              if (action === 'remove') onRemove(entry);
              else onMove(entry, action === 'up' ? -1 : 1);
            }}
          />
          <AddSheet
            visible={fabOpen}
            onClose={() => setFabOpen(false)}
            onPick={(mode) => {
              setFabOpen(false);
              onAdd(mode);
            }}
          />
        </>
      )}
    </View>
  );
}

/** The "+" FAB's choices, as a Material bottom sheet (what an authenticator app shows). */
function AddSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (mode: 'scan' | 'type') => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button">
        <View />
      </TouchableOpacity>
      <View style={styles.sheet} {...modalA11y('Add a UI')}>
        <View style={styles.handle} />
        <Text style={styles.sheetTitle} {...headingA11y(2)}>Add a UI</Text>
        <List.Item
          title="Scan a QR code"
          description="Shown in the app's web version under “Open on mobile”"
          accessibilityRole="button"
          accessibilityLabel="Scan a QR code"
          onPress={() => onPick('scan')}
          left={(p) => <List.Icon {...p} icon="qrcode-scan" />}
          style={styles.sheetItem}
        />
        <List.Item
          title="Type an address"
          description="The https address of the UI"
          accessibilityRole="button"
          accessibilityLabel="Type an address"
          onPress={() => onPick('type')}
          left={(p) => <List.Icon {...p} icon="keyboard-outline" />}
          style={styles.sheetItem}
        />
      </View>
    </Modal>
  );
}

/** One UI's actions, as a Material bottom sheet: remove it, or move it up/down the list. */
function EntrySheet({
  entry,
  canMoveUp,
  canMoveDown,
  onClose,
  onPick,
}: {
  entry: HubEntry | null;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onClose: () => void;
  onPick: (action: 'remove' | 'up' | 'down') => void;
}) {
  return (
    <Modal visible={!!entry} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button">
        <View />
      </TouchableOpacity>
      {entry && (
        <View style={styles.sheet} {...modalA11y(entry.name)}>
          <View style={styles.handle} />
          <View style={styles.sheetHeader}>
            <UiIcon name={entry.name} icon={entry.icon} color={entry.themeColor} size={40} />
            <View style={styles.rowText}>
              <Text style={styles.sheetEntryName} numberOfLines={1} {...headingA11y(2)}>{entry.name}</Text>
              <Text style={styles.rowDomain} numberOfLines={1}>{domainOf(entry.baseUrl)}</Text>
            </View>
          </View>
          {canMoveUp && (
            <List.Item
              title="Move up"
              accessibilityRole="button"
              accessibilityLabel={`Move ${entry.name} up`}
              onPress={() => onPick('up')}
              left={(p) => <List.Icon {...p} icon="arrow-up" />}
              style={styles.sheetItem}
            />
          )}
          {canMoveDown && (
            <List.Item
              title="Move down"
              accessibilityRole="button"
              accessibilityLabel={`Move ${entry.name} down`}
              onPress={() => onPick('down')}
              left={(p) => <List.Icon {...p} icon="arrow-down" />}
              style={styles.sheetItem}
            />
          )}
          <List.Item
            title="Remove"
            description="Takes it off your list and signs you out of it on this phone"
            titleStyle={{ color: theme.danger }}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${entry.name}`}
            onPress={() => onPick('remove')}
            left={(p) => <List.Icon {...p} icon="delete-outline" color={theme.danger} />}
            style={styles.sheetItem}
          />
        </View>
      )}
    </Modal>
  );
}

function EntryRow({
  entry,
  running,
  pending,
  attention = 0,
  editing,
  first,
  last,
  onOpen,
  onRemove,
  onMove,
  onMore,
}: {
  entry: HubEntry;
  running: boolean;
  pending: number;
  attention?: number;
  editing: boolean;
  first: boolean;
  last: boolean;
  onOpen: () => void;
  onRemove: () => void;
  onMove: (delta: number) => void;
  onMore: () => void;
}) {
  const domain = domainOf(entry.baseUrl);
  // The row is one control ("Acme CRM, crm.acme.com, open"); in edit mode the reorder/remove buttons
  // are separate controls, and the same actions are also offered as accessibility actions on the
  // row so a screen-reader user can reorder without hunting for the small buttons.
  return (
    <View style={styles.row}>
      <TouchableRipple
        style={styles.rowMain}
        onPress={onOpen}
        // a long press opens the row's actions, as in an authenticator app
        onLongPress={editing ? undefined : onMore}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={`${entry.name}, ${domain}${entry.invalid ? ', address no longer accepted' : ''}${running ? ', open' : ''}${pending ? `, ${pendingText(pending)}` : ''}${attention ? `, ${offlineTexts(hubLang()).attention(attention)}` : ''}`}
        accessibilityHint={entry.invalid ? 'Explains why it cannot be opened' : 'Opens this UI'}
        accessibilityActions={[
          ...(!first ? [{ name: 'moveUp', label: 'Move up' }] : []),
          ...(!last ? [{ name: 'moveDown', label: 'Move down' }] : []),
          { name: 'remove', label: 'Remove' },
        ]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'moveUp') onMove(-1);
          else if (e.nativeEvent.actionName === 'moveDown') onMove(1);
          else if (e.nativeEvent.actionName === 'remove') onRemove();
        }}
      >
        <View style={[styles.rowInner, entry.invalid ? styles.rowInvalid : null]}>
          <View>
            <UiIcon name={entry.name} icon={entry.icon} color={entry.themeColor} size={40} />
            {running && <View style={styles.runningDot} />}
          </View>
          <View style={styles.rowText}>
            <Text style={styles.rowName} numberOfLines={1}>{entry.name}</Text>
            <Text style={styles.rowDomain} numberOfLines={1}>{running ? `${domain} · open` : domain}</Text>
            {!!entry.invalid && <Text style={styles.rowInvalidText} numberOfLines={2}>{`Can't be opened: ${entry.invalid}`}</Text>}
            {pending > 0 && <Text style={styles.rowPending} numberOfLines={1}>{pendingText(pending)}</Text>}
            {attention > 0 && <Text style={styles.rowPending} numberOfLines={1}>{offlineTexts(hubLang()).attention(attention)}</Text>}
          </View>
        </View>
      </TouchableRipple>
      {!editing && (
        // its own control beside the row (never a button inside the row's button)
        <IconButton icon="dots-vertical" iconColor={theme.muted} onPress={onMore} accessibilityLabel={`More options for ${entry.name}`} />
      )}
      {editing && (
        <View style={styles.editActions}>
          <IconButton icon="arrow-up" disabled={first} onPress={() => onMove(-1)} accessibilityLabel={`Move ${entry.name} up`} />
          <IconButton icon="arrow-down" disabled={last} onPress={() => onMove(1)} accessibilityLabel={`Move ${entry.name} down`} />
          <IconButton icon="delete-outline" iconColor={theme.danger} onPress={onRemove} accessibilityLabel={`Remove ${entry.name}`} />
        </View>
      )}
    </View>
  );
}

/** The row's badge for the offline send queue. */
const pendingText = (n: number) => (n === 1 ? '1 change pending' : `${n} changes pending`);

const styles = themed(() => StyleSheet.create({
  rowPending: { color: theme.warning, fontSize: 12, fontWeight: '600' },
  rowInvalid: { opacity: 0.6 },
  rowInvalidText: { color: theme.danger, fontSize: 12 },
  notice: { color: theme.warning, backgroundColor: theme.warningBg, fontSize: 14, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
  search: { marginHorizontal: theme.spacing.md, marginTop: theme.spacing.sm, backgroundColor: theme.background },
  list: { paddingVertical: theme.spacing.sm, paddingBottom: 96 },
  divider: { marginLeft: 72 },
  noMatch: { alignSelf: 'center', marginTop: theme.spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface },
  rowMain: { flex: 1 },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 72, paddingLeft: theme.spacing.md, paddingRight: 12 },
  rowText: { flex: 1 },
  rowName: { fontSize: 16, color: theme.ink },
  rowDomain: { fontSize: 14, color: theme.muted },
  runningDot: { position: 'absolute', right: -1, bottom: 12, width: 12, height: 12, borderRadius: 6, backgroundColor: theme.success, borderWidth: 2, borderColor: theme.surface },
  editActions: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  fab: { position: 'absolute', right: 16, bottom: 16 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: theme.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingBottom: 24 },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: theme.border, marginTop: 12 },
  sheetTitle: { fontSize: 22, color: theme.ink, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 8 },
  sheetItem: { paddingHorizontal: 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 8, gap: 16 },
  sheetEntryName: { fontSize: 16, color: theme.ink },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primaryContainer, marginBottom: theme.spacing.sm },
  emptyButton: { marginTop: theme.spacing.md, alignSelf: 'stretch', maxWidth: 340 },
}));
