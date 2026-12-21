import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SplitMenuButton } from './SplitMenuButton';
import { MateuButton } from '../ui/controls';
import { interpolate } from '../core/expressions';
import { buttonGroupMembers, splitButtonParts } from '../core/buttonGroup';
import { buttonPressOf } from '../core/buttonRoute';
import { actionScopeOf, toolbarCapacity, toolbarLayout, triggerState, type ActionNode, type ActionScope } from '../core/actionMenus';
import { ActionMenuButton, useActionRunner, useActionWords } from './ActionMenu';
import { useBusyAction } from './usePendingAction';

type Dict = Record<string, unknown>;
type Ctx = { state?: unknown; data?: unknown; appState?: unknown; appData?: unknown };

/**
 * One wire Button wherever a bar draws it (page header toolbar, bottom bar, form actions, listing
 * toolbar, content). A ButtonGroup (children, no action of its own) is ONE trigger opening an action
 * sheet of its buttons; a split button is the primary + ▾; a plain button follows its
 * `enabledWhen` / `visibleWhen` / `disabledReason` / `confirm` (core actionTree) — a hidden one is not
 * drawn, a disabled one says why (its accessible name and hint).
 */
export function ToolbarButton({ button, ctx, scope: given, runAction }: { button: Dict; ctx: Ctx; scope?: ActionScope; runAction: (actionId: string, parameters?: Dict) => void }) {
  const scope = given ?? actionScopeOf(ctx);
  const runNode = useActionRunner(ctx);
  const id = String(button['actionId'] ?? button['id'] ?? '');
  const busy = useBusyAction(id);
  const pending = busy.pending;
  const split = splitButtonParts(button);
  if (split) {
    return <SplitMenuButton primary={split.primary} more={split.more} ctx={ctx} scope={scope} pending={pending} busy={busy} run={runAction} />;
  }
  const node = button as unknown as ActionNode;
  if (buttonGroupMembers(button)) {
    return (
      <ActionMenuButton
        trigger={node}
        scope={scope}
        ctx={ctx}
        run={runAction}
        buttonStyle={button['buttonStyle'] as string | undefined}
        color={button['color'] as string | undefined}
        size={button['size'] as string | undefined}
      />
    );
  }
  const state = triggerState(node, scope);
  if (!state.visible) return null;
  const label = interpolate(String(button['label'] ?? id), ctx as never);
  return (
    <MateuButton
      label={label}
      buttonStyle={button['buttonStyle'] as string | undefined}
      color={button['color'] as string | undefined}
      size={button['size'] as string | undefined}
      disabled={!state.enabled || pending || buttonPressOf(button, ctx).kind === 'unresolvedRoute'}
      loading={busy.busy}
      busyText={busy.busyText(label)}
      accessibilityLabel={!state.enabled && state.reason ? `${label}, ${state.reason}` : undefined}
      accessibilityHint={state.reason ?? undefined}
      onPress={() => runNode(node, state.confirm, runAction)}
    />
  );
}

/**
 * A bar of wire Buttons that do not all have to fit: measured by its width, the ones beyond it go
 * into a "More" trigger (primaries stay out first — the core's overflowSplit), sections kept.
 */
export function ActionToolbar({ buttons, ctx, scope: given, runAction, style }: {
  buttons: Dict[];
  ctx: Ctx;
  scope?: ActionScope;
  runAction: (actionId: string, parameters?: Dict) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [width, setWidth] = useState(0);
  const words = useActionWords();
  const scope = given ?? actionScopeOf(ctx);
  const nodes = buttons as unknown as ActionNode[];
  const labels = buttons.map((b) => interpolate(String(b['label'] ?? b['actionId'] ?? ''), ctx as never));
  const { inline, more } = toolbarLayout(nodes, toolbarCapacity(labels, width), scope, words.more);
  return (
    <View style={[styles.bar, style]} onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}>
      {inline.map((b, i) => (
        <ToolbarButton key={i} button={b as unknown as Dict} ctx={ctx} scope={scope} runAction={runAction} />
      ))}
      {more && (
        <ActionMenuButton trigger={more} scope={scope} ctx={ctx} run={runAction} label={words.more} accessibilityLabel={words.moreActions} buttonStyle="tertiary" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
