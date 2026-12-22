import React, { useEffect, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Divider, IconButton, Text as PaperText } from 'react-native-paper';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { MateuButton, MIcon } from '../ui/controls';
import { buttonA11y, headingA11y, modalA11y } from '../a11y/a11y';
import { theme, themed } from '../theme';
import { interpolate } from '../core/expressions';
import { uiLocale } from '../core/money';
import {
  actionMenuWords, itemConfirmation, menuEntries, menuItemA11y, menuPageAt, runConfirmed, triggerState,
  type ActionNode, type ActionScope, type MenuEntry,
} from '../core/actionMenus';
import { useViewController } from './MateuViewHost';
import { useButtonPress } from './useButtonPress';

type Dict = Record<string, unknown>;
type Item = Extract<MenuEntry, { kind: 'item' }>;

/** The words of the action menus, in the UI's language. */
export const useActionWords = () => actionMenuWords(uiLocale());

/**
 * A menu of actions as a Material BOTTOM SHEET (a phone's menu): section headings, separators, and
 * a submenu opened IN the sheet (drill-in, with a back row) — three levels at most (the core's menu
 * model). A disabled item stays in the list, readable, with its reason under it and in its name.
 */
export function ActionSheet({ visible, title, entries, onClose, onPick }: {
  visible: boolean;
  title: string;
  entries: MenuEntry[];
  onClose: () => void;
  onPick: (item: Item) => void;
}) {
  const words = useActionWords();
  const [path, setPath] = useState<number[]>([]);
  useEffect(() => { if (!visible) setPath([]); }, [visible]);
  const page = menuPageAt(title, entries, path);
  const back = () => setPath((p) => p.slice(0, -1));
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => (page.depth > 0 ? back() : onClose())}>
      <View style={styles.backdrop}>
        <TouchableOpacity {...buttonA11y({ label: 'Close' })} style={styles.dismiss} onPress={onClose} />
        <View style={styles.sheet} {...modalA11y(page.title)}>
          <View style={styles.handle} />
          {page.depth > 0 ? (
            <TouchableOpacity {...buttonA11y({ label: `${words.back}, ${page.title}` })} style={styles.backRow} onPress={back}>
              <MIcon name="arrow-left" size={22} color={theme.ink} />
              <PaperText variant="titleMedium" style={styles.backTitle} numberOfLines={1}>{page.title}</PaperText>
            </TouchableOpacity>
          ) : (
            !!page.title && <PaperText variant="titleMedium" style={styles.sheetTitle} numberOfLines={1} {...headingA11y(2)}>{page.title}</PaperText>
          )}
          <ScrollView>
            {page.entries.map((entry, i) => {
              if (entry.kind === 'separator') return <Divider key={i} style={styles.separator} />;
              if (entry.kind === 'heading') {
                return <Text key={i} style={styles.heading} {...headingA11y(3)}>{entry.label}</Text>;
              }
              const a11y = menuItemA11y(entry, words);
              return (
                <TouchableOpacity
                  key={i}
                  {...buttonA11y({ label: a11y.label, hint: a11y.hint, disabled: a11y.disabled, role: 'menuitem' })}
                  style={styles.row}
                  // a disabled item stays focusable (its reason is read), it just does nothing
                  onPress={() => {
                    if (entry.children) setPath((p) => [...p, i]);
                    else if (entry.enabled) onPick(entry);
                  }}
                >
                  <View style={styles.rowText}>
                    <Text style={[styles.rowLabel, !!entry.node?.populated && styles.rowLabelPopulated, !entry.enabled && styles.rowLabelDisabled]} numberOfLines={2}>{entry.label}</Text>
                    {!entry.enabled && !!entry.reason && <Text style={styles.reason} numberOfLines={3}>{entry.reason}</Text>}
                  </View>
                  {!!entry.children && <MIcon name="chevron-right" size={22} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Runs a node picked from a menu (or pressed in a toolbar): asks its `confirm` first — through the
 * session's confirmation dialog, after the sheet has gone (iOS cannot present a Modal while another
 * is being dismissed) —, then a `route` navigates and anything else runs `run(actionId, parameters)`.
 */
export function useActionRunner(ctx: { state?: unknown; data?: unknown }) {
  const controller = useViewController();
  const pressButton = useButtonPress();
  const words = useActionWords();
  return (node: ActionNode, confirm: string | null, run: (actionId: string, parameters?: Dict) => void, afterSheet = false) => {
    const dict = node as unknown as Dict;
    const id = String(node.actionId ?? dict['id'] ?? '');
    const label = interpolate(String(node.label ?? id), ctx as never);
    const press = pressButton(dict, ctx, () => run(id, (dict['parameters'] as Dict | undefined) ?? undefined), label);
    const go = () => void runConfirmed(confirm, (q) => controller.session.confirmAction(itemConfirmation(q, { ...dict, label }, words)), () => press.onPress());
    if (afterSheet && confirm) setTimeout(go, Platform.OS === 'ios' ? 400 : 50);
    else go();
  };
}

/**
 * A button that opens its children as an action sheet (a ButtonGroup, a row's ⋮, the app header's
 * menus, "More" of a toolbar that does not fit). Not drawn when every child is hidden.
 */
export function ActionMenuButton({ trigger, scope, ctx, run, label, buttonStyle, color, size, icon, accessibilityLabel }: {
  trigger: ActionNode;
  scope: ActionScope;
  ctx: { state?: unknown; data?: unknown };
  run: (actionId: string, parameters?: Dict) => void;
  label?: string;
  buttonStyle?: string | null;
  color?: string | null;
  size?: string | null;
  /** draw an icon button (e.g. `dots-vertical` for a row) instead of a labelled one */
  icon?: string;
  accessibilityLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const runNode = useActionRunner(ctx);
  const state = triggerState(trigger, scope);
  if (!state.visible) return null;
  const entries = menuEntries(trigger.children, scope);
  const text = label ?? interpolate(String(trigger.label ?? ''), ctx as never);
  const name = accessibilityLabel ?? `${text}, menu`;
  const disabled = !state.enabled;
  return (
    <>
      {icon ? (
        <IconButton
          icon={icon}
          size={20}
          disabled={disabled}
          accessibilityLabel={name}
          accessibilityHint={state.reason ?? undefined}
          accessibilityState={{ disabled, expanded: open }}
          onPress={() => setOpen(true)}
        />
      ) : (
        <MateuButton
          label={text}
          buttonStyle={buttonStyle}
          color={color}
          size={size}
          iconRight={open ? 'menu-up' : 'menu-down'}
          disabled={disabled}
          accessibilityLabel={disabled && state.reason ? `${name}, ${state.reason}` : name}
          accessibilityHint={state.reason ?? undefined}
          onPress={() => setOpen(true)}
        />
      )}
      <ActionSheet
        visible={open}
        title={text}
        entries={entries}
        onClose={() => setOpen(false)}
        onPick={(item) => {
          setOpen(false);
          runNode(item.node, item.confirm, run, true);
        }}
      />
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.32)' },
  dismiss: { flex: 1 },
  sheet: { maxHeight: '75%', backgroundColor: theme.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingBottom: 24 },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: theme.border, marginVertical: 12 },
  sheetTitle: { paddingHorizontal: 20, paddingBottom: 8, color: theme.ink },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: theme.minTouch },
  backTitle: { color: theme.ink, flex: 1 },
  heading: { color: theme.muted, fontSize: 12, fontWeight: '600', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4, textTransform: 'uppercase' },
  separator: { marginVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 10, minHeight: theme.minTouch, gap: 8 },
  rowText: { flex: 1 },
  rowLabel: { color: theme.ink, fontSize: 16 },
  rowLabelDisabled: { color: theme.disabled },
  // a row action with records behind it ("Notes (3)"): emphasised, like the action panel's
  rowLabelPopulated: { fontWeight: '700' },
  reason: { color: theme.muted, fontSize: 14, marginTop: 2 },
}));
