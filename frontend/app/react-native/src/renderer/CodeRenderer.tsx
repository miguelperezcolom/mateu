import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import { theme, themed } from '../theme';
import { MateuButton } from '../ui/controls';
import { chromeLanguageOf } from '../core/chromeLanguage';
import {
  chromeCatalogue, codeItems, diffRows, linesOf, markOf, noteKeys, placedNotes,
  type CodeNoteLines, type CodeSide, type DiffRow, type PlacedNote,
} from '../shared/mateuLib';
import { uiLocale } from '../core/money';
import { useViewController } from './MateuViewHost';
import { copyText } from './copyText';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' });

/**
 * A piece of code: monospaced, its spaces as written, scrolling sideways (wrapping with `wrapLines`),
 * with Copy, line numbers when asked and, with `before`, what changed, long unchanged runs folded. With
 * a `lineActionId` a line's number runs the action with `_line` and `_endLine` (the same: a range is not
 * picked by touch) and `_side` in a diff. Its `notes` mark their lines and draw their content under the
 * last one; the code then wraps, so a note is as wide as the screen. Always one column, `sideBySide` too.
 * The text is never a template. No colours: the highlighter is not part of the app.
 */
export function CodeRenderer({ metadata: m, content }: { metadata: Record<string, unknown>; content: (component: unknown) => React.ReactNode }) {
  const controller = useViewController();
  const code = String(m['code'] ?? '');
  const before = m['before'] == null ? undefined : String(m['before']);
  const fileName = m['fileName'] ? String(m['fileName']) : '';
  const lineActionId = m['lineActionId'] ? String(m['lineActionId']) : '';
  const numbered = m['lineNumbers'] === true || !!lineActionId;
  const firstLine = Number(m['firstLine'] ?? 1) || 1;
  const words = chromeCatalogue(chromeLanguageOf(uiLocale()));
  const now = useMemo(() => linesOf(code), [code]);
  const old = useMemo(() => (before === undefined ? [] : linesOf(before)), [before]);
  const rows = useMemo<DiffRow[]>(() => (before === undefined ? now.map((_, after) => ({ kind: 'same', after })) : diffRows(old, now)), [before, old, now]);
  const notes = noteKeys((m['notes'] as (CodeNoteLines & { content?: unknown })[] | undefined) ?? []);
  const placed = placedNotes(rows, notes, firstLine);
  const wrap = m['wrapLines'] === true || placed.some((note) => note.drawn);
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

  const number = (r: DiffRow, side: CodeSide) => {
    if (!numbered) return null;
    const index = r[side];
    if (index === undefined) return <View style={styles.number} />;
    const line = index + firstLine;
    const text = <Text style={[styles.code, styles.numberText, !!lineActionId && styles.numberLink]} selectable={false}>{line}</Text>;
    const label = [
      words.codeLine.replace('{line}', String(line)),
      ...(before !== undefined && side === 'before' ? [words.codePrevious] : []),
      ...(markOf(placed, r, before === undefined ? undefined : side, firstLine) ? [words.codeMarked.toLowerCase()] : []),
    ].join(', ');
    return lineActionId ? (
      <Pressable style={styles.number} accessibilityRole="button" accessibilityLabel={label}
        onPress={() => void controller.runAction(lineActionId, { _line: line, _endLine: line, ...(before !== undefined ? { _side: side } : {}) })}>
        {text}
      </Pressable>
    ) : <View style={styles.number}>{text}</View>;
  };
  // a shape as well as its place: the dot of one line, the bracket of several
  const mark = (r: DiffRow) => {
    if (!placed.length) return null;
    const kind = markOf(placed, r, undefined, firstLine);
    const says = !lineActionId && (kind === 'one' || kind === 'start');
    return (
      <Text style={[styles.code, styles.mark]} selectable={false} accessibilityLabel={says ? words.codeMarked : undefined}>
        {kind === 'one' ? '●' : kind === 'start' ? '┌' : kind === 'middle' ? '│' : kind === 'end' ? '└' : ' '}
      </Text>
    );
  };
  const lineText = (value: string) => <Text style={[styles.code, styles.line, wrap && styles.lineWrapped]} selectable>{value || ' '}</Text>;
  const row = (r: DiffRow) => (
    <View style={[styles.row, r.kind === 'added' && styles.added, r.kind === 'removed' && styles.removed]}>
      {mark(r)}
      {before !== undefined ? number(r, 'before') : null}
      {number(r, 'after')}
      {before !== undefined ? <Text style={[styles.code, styles.sign]}>{r.kind === 'added' ? '+' : r.kind === 'removed' ? '−' : ' '}</Text> : null}
      {lineText(r.kind === 'removed' ? old[r.before!]! : now[r.after!]!)}
    </View>
  );
  const note = (n: PlacedNote) => {
    const label = n.from === n.to ? words.codeNote.replace('{line}', String(n.to))
      : words.codeNoteLines.replace('{line}', String(n.from)).replace('{endLine}', String(n.to));
    return (
      <View key={n.key} style={styles.note} accessibilityLabel={n.side === 'before' ? `${label}, ${words.codePrevious}` : label}>
        {content(notes.find((it) => it.key === n.key)?.content)}
      </View>
    );
  };

  const body = (
    <View style={styles.body}>
      {codeItems({ rows, notes: placed, folding: before !== undefined, unfolded: new Set(unfolded), sideBySide: false }).map((item) => {
        if (item.kind === 'row') return <React.Fragment key={item.key}>{row(item.row)}</React.Fragment>;
        if (item.kind === 'notes') return <React.Fragment key={item.key}>{item.notes.map(note)}</React.Fragment>;
        if (item.kind !== 'fold') return null;
        return (
          <Pressable key={item.key} accessibilityRole="button" style={styles.fold} onPress={() => setUnfolded([...unfolded, ...item.rows])}>
            <Text style={styles.foldText}>{words.codeUnchanged.replace('{count}', String(item.rows.length))}</Text>
          </Pressable>
        );
      })}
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
  mark: { width: 12, textAlign: 'center' },
  note: { paddingHorizontal: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border, backgroundColor: theme.background },
  sign: { width: 14, textAlign: 'center', color: theme.faint },
  line: { paddingHorizontal: 8 },
  lineWrapped: { flex: 1, flexShrink: 1 },
  fold: { paddingHorizontal: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  foldText: { color: theme.primary, fontSize: 12 },
}));
