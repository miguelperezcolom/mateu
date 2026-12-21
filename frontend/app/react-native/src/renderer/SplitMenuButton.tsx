import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MateuButton } from '../ui/controls';
import { interpolate } from '../core/expressions';
import { menuEntries, triggerState, type ActionNode, type ActionScope } from '../core/actionMenus';
import { ActionSheet, useActionRunner, useActionWords } from './ActionMenu';
import type { BusyAction } from './usePendingAction';

type Dict = Record<string, unknown>;

/**
 * A SPLIT button (a ButtonGroup with a primary): the primary as a button of its own, joined to a
 * ▾ button named "More actions" that opens the other buttons as an action sheet (sections,
 * separators, submenus, disabled reasons, confirmations) — each run like a button of its own.
 */
export function SplitMenuButton({ primary, more, ctx, scope, run, pending, busy }: {
  primary: Dict;
  more: Dict[];
  ctx: { state?: unknown; data?: unknown };
  scope: ActionScope;
  /** runs a part that is an action (not a route) */
  run: (actionId: string, parameters?: Dict) => void;
  pending?: boolean;
  /** the primary's busy state (core/busyButton.ts); absent: `pending` shows the spinner */
  busy?: BusyAction;
}) {
  const [open, setOpen] = useState(false);
  const runNode = useActionRunner(ctx);
  const words = useActionWords();
  const primaryNode = primary as unknown as ActionNode;
  const state = triggerState(primaryNode, scope);
  if (!state.visible) return null;
  const label = interpolate(String(primary['label'] ?? primary['actionId'] ?? ''), ctx as never);
  const entries = menuEntries(more as unknown as ActionNode[], scope);
  return (
    <View style={styles.row} accessibilityRole="none">
      <MateuButton
        label={label}
        buttonStyle={primary['buttonStyle'] as string | undefined}
        color={primary['color'] as string | undefined}
        size={primary['size'] as string | undefined}
        disabled={!state.enabled || pending}
        loading={busy ? busy.busy : pending}
        busyText={busy?.busyText(label)}
        accessibilityLabel={!state.enabled && state.reason ? `${label}, ${state.reason}` : undefined}
        accessibilityHint={state.reason ?? undefined}
        style={styles.primary}
        onPress={() => runNode(primaryNode, state.confirm, run)}
      />
      {entries.length > 0 && (
        <MateuButton
          label=""
          buttonStyle={primary['buttonStyle'] as string | undefined}
          color={primary['color'] as string | undefined}
          size={primary['size'] as string | undefined}
          iconRight={open ? 'menu-up' : 'menu-down'}
          accessibilityLabel={words.moreActions}
          compact
          style={styles.more}
          onPress={() => setOpen(true)}
        />
      )}
      <ActionSheet
        visible={open}
        title={label}
        entries={entries}
        onClose={() => setOpen(false)}
        onPick={(item) => { setOpen(false); runNode(item.node, item.confirm, run, true); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
  primary: { borderTopRightRadius: 4, borderBottomRightRadius: 4, marginRight: 1 },
  more: { borderTopLeftRadius: 4, borderBottomLeftRadius: 4, minWidth: 40 },
});
