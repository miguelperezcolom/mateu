import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import { TouchableOpacity } from '../ui/Touchable';
import { theme, themed } from '../theme';
import { announce, buttonA11y } from '../a11y/a11y';
import { bulkBarShown, bulkBarWords, selectedCountText } from '../core/bulkBar';
import { uiLocale } from '../core/money';
import type { ActionScope } from '../core/actionMenus';
import { ActionToolbar } from './ToolbarButton';

type Dict = Record<string, unknown>;

/**
 * The bulk bar on a phone (design/backoffice-components.md §4): the selection-mode action bar —
 * "{n} selected", the actions on the selected rows (those that do not fit go under "More", a sheet)
 * and "Clear selection". Drawn only while rows are selected; a toolbar named "Actions on the
 * selected rows"; the count is announced when it changes.
 */
export function BulkBar({ count, buttons, ctx, scope, runAction, onClear }: {
  count: number;
  buttons: Dict[];
  ctx: { state: Dict; data?: unknown; appState?: unknown; appData?: unknown };
  scope: ActionScope;
  runAction: (actionId: string, parameters?: Dict) => void;
  onClear: () => void;
}) {
  const words = bulkBarWords(uiLocale());
  const text = selectedCountText(count, words);
  const last = useRef(0);
  useEffect(() => {
    if (count > 0 && count !== last.current) announce(text);
    last.current = count;
  }, [count, text]);
  if (!bulkBarShown(count)) return null;
  return (
    <View style={styles.bar} accessibilityRole="toolbar" accessibilityLabel={words.name}>
      <Text style={styles.count}>{text}</Text>
      <ActionToolbar buttons={buttons} ctx={ctx as never} scope={scope} runAction={runAction} style={styles.actions} />
      <TouchableOpacity {...buttonA11y({ label: words.clear })} onPress={onClear} style={styles.clear}>
        <Text style={styles.clearText}>{words.clear}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  bar: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, paddingVertical: 8, marginTop: 8,
    borderRadius: 12, backgroundColor: theme.primaryContainer,
  },
  count: { fontSize: 16, fontWeight: "600", color: theme.onPrimaryContainer },
  actions: { flex: 1, minWidth: 0 },
  clear: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  clearText: { fontSize: 14, fontWeight: '600', color: theme.primary },
}));
