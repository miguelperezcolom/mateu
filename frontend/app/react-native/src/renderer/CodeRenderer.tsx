import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import { theme, themed } from '../theme';
import { MateuButton } from '../ui/controls';
import { chromeLanguageOf } from '../core/chromeLanguage';
import { chromeCatalogue, diffRows, foldRows, linesOf, type DiffRow } from '../shared/mateuLib';
import { uiLocale } from '../core/money';
import { useViewController } from './MateuViewHost';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' });

/** Copies on the web; on a device with the core's clipboard, else through the share sheet. */
async function copyText(text: string): Promise<boolean> {
  const web = (globalThis as { navigator?: { clipboard?: { writeText: (t: string) => Promise<void> } } }).navigator?.clipboard;
  if (web) return web.writeText(text).then(() => true, () => false);
  const core = (require('react-native') as { Clipboard?: { setString: (t: string) => void } }).Clipboard;
  if (core) { core.setString(text); return true; }
  await Share.share({ message: text });
  return false;
}

/**
 * A piece of code: monospaced, its spaces as written, scrolling sideways (wrapping with `wrapLines`),
 * with Copy, line numbers when asked and, with `before`, what changed, long unchanged runs folded. With
 * a `lineActionId` a line's number runs the action with `_line` (and `_side` in a diff). The text is
 * never a template. No colours: the highlighter is not part of the app.
 */
export function CodeRenderer({ metadata: m }: { metadata: Record<string, unknown> }) {
  const controller = useViewController();
  const code = String(m['code'] ?? '');
  const before = m['before'] == null ? undefined : String(m['before']);
  const fileName = m['fileName'] ? String(m['fileName']) : '';
  const lineActionId = m['lineActionId'] ? String(m['lineActionId']) : '';
  const numbered = m['lineNumbers'] === true || !!lineActionId;
  const firstLine = Number(m['firstLine'] ?? 1) || 1;
  const wrap = m['wrapLines'] === true;
  const words = chromeCatalogue(chromeLanguageOf(uiLocale()));
  const now = useMemo(() => linesOf(code), [code]);
  const old = useMemo(() => (before === undefined ? [] : linesOf(before)), [before]);
  const groups = useMemo(() => (before === undefined ? [] : foldRows(diffRows(old, now))), [before, old, now]);
  const [unfolded, setUnfolded] = useState<number[]>([]);
  useEffect(() => setUnfolded([]), [code, before]);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    if (!(await copyText(code))) return;
    setCopied(true);
    AccessibilityInfo.announceForAccessibility(words.agentCodeCopied);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  const number = (index: number | undefined, side?: 'before' | 'after') => {
    if (!numbered) return null;
    if (index === undefined) return <View style={styles.number} />;
    const line = index + firstLine;
    const text = <Text style={[styles.code, styles.numberText, !!lineActionId && styles.numberLink]} selectable={false}>{line}</Text>;
    return lineActionId ? (
      <Pressable style={styles.number} accessibilityRole="button" accessibilityLabel={words.codeLine.replace('{line}', String(line))}
        onPress={() => void controller.runAction(lineActionId, { _line: line, ...(side ? { _side: side } : {}) })}>
        {text}
      </Pressable>
    ) : <View style={styles.number}>{text}</View>;
  };
  const lineText = (value: string) => <Text style={[styles.code, styles.line, wrap && styles.lineWrapped]} selectable>{value || ' '}</Text>;
  const row = (r: DiffRow) => (
    <View key={`${r.before ?? ''}:${r.after ?? ''}`} style={[styles.row, r.kind === 'added' && styles.added, r.kind === 'removed' && styles.removed]}>
      {number(r.before, 'before')}
      {number(r.after, 'after')}
      <Text style={[styles.code, styles.sign]}>{r.kind === 'added' ? '+' : r.kind === 'removed' ? '−' : ' '}</Text>
      {lineText(r.kind === 'removed' ? old[r.before!]! : now[r.after!]!)}
    </View>
  );

  const body = (
    <View style={styles.body}>
      {before !== undefined
        ? groups.map((group, at) => group.folded && !unfolded.includes(at) ? (
            <Pressable key={`f${at}`} accessibilityRole="button" style={styles.fold} onPress={() => setUnfolded([...unfolded, at])}>
              <Text style={styles.foldText}>{words.codeUnchanged.replace('{count}', String(group.rows.length))}</Text>
            </Pressable>
          ) : <React.Fragment key={`g${at}`}>{group.rows.map(row)}</React.Fragment>)
        : now.map((value, index) => (
            <View key={index} style={styles.row}>{number(index)}{lineText(value)}</View>
          ))}
    </View>
  );

  return (
    <View style={styles.box} accessibilityLabel={fileName || words.codeBlock}>
      <View style={styles.header}>
        <Text style={[styles.code, styles.fileName]}>{fileName}</Text>
        <MateuButton label={copied ? words.copied : words.copy} buttonStyle="tertiary" onPress={() => void copy()} />
      </View>
      {wrap ? body : <ScrollView horizontal contentContainerStyle={styles.scroll}>{body}</ScrollView>}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, borderRadius: theme.radiusSm, backgroundColor: theme.background, marginVertical: 4 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
  fileName: { flex: 1 },
  scroll: { flexGrow: 1 },
  body: { flexGrow: 1, paddingVertical: 8 },
  row: { flexDirection: 'row' },
  added: { backgroundColor: 'rgba(18,183,106,0.16)' },
  removed: { backgroundColor: 'rgba(240,68,56,0.16)' },
  code: { fontFamily: MONO, fontSize: 12, lineHeight: 18, color: theme.ink },
  number: { minWidth: 40, paddingRight: 8, paddingLeft: 4, alignItems: 'flex-end' },
  numberText: { color: theme.faint },
  numberLink: { textDecorationLine: 'underline' },
  sign: { width: 14, textAlign: 'center', color: theme.faint },
  line: { paddingHorizontal: 8 },
  lineWrapped: { flex: 1, flexShrink: 1 },
  fold: { paddingHorizontal: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  foldText: { color: theme.primary, fontSize: 12 },
}));
