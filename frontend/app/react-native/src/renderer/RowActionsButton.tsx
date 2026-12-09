import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { actionScopeOf, rowActionNodes } from '../core/actionMenus';
import { ActionMenuButton, useActionWords } from './ActionMenu';
import { useViewController } from './MateuViewHost';

type Dict = Record<string, unknown>;

/**
 * A row's actions (its action / actionGroup / menu cells — `ColumnAction`s) as a ⋮ button opening
 * an action sheet: sections, separators, submenus, the server's per-row `disabled` with its reason,
 * and a `confirm` asked first. Each runs the crud's `action-on-row-<method>` with the row.
 */
export function RowActionsButton({ row, actionColumnIds, state, style }: {
  row: Dict;
  actionColumnIds: string[];
  state: Dict;
  style?: StyleProp<ViewStyle>;
}) {
  const controller = useViewController();
  const words = useActionWords();
  if (actionColumnIds.length === 0) return null;
  const nodes = rowActionNodes(row, actionColumnIds);
  if (nodes.length === 0) return null;
  return (
    <View style={style}>
      <ActionMenuButton
        trigger={{ label: words.rowActions, children: nodes }}
        scope={actionScopeOf({ state })}
        ctx={{ state }}
        icon="dots-vertical"
        label={words.rowActions}
        accessibilityLabel={words.rowActions}
        run={(actionId) => void controller.runAction(actionId, { _clickedRow: row })}
      />
    </View>
  );
}
