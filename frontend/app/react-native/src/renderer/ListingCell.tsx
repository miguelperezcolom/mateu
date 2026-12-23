/**
 * What a listing draws by value and by rule (wave 1 §2–§3) on the phone: a cell's icon, its status
 * chip or its (toned) text — the decision is crudListing.cellLook (core/toneRules, corpus
 * tone-rules.json) — a row's tone as the coloured edge + light wash, and the summary band of a
 * search answer (core/listingSummary).
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Icon } from 'react-native-paper';
import { Text } from '../ui/Text';
import { StatusChip } from '../ui/controls';
import { toneColors, toneOf } from '../ui/looks';
import { materialIconOf } from '../ui/wireIcons';
import { dense, theme, themed } from '../theme';
import { cellLook, type ColDef } from './crudListing';
import { cellText } from './cellText';
import { lookupCellValue, barGeometry } from '../shared/mateuLib';
import { backofficeTexts, summaryValueLabel, type SummaryLine } from '../core/listingSummary';
import { uiLocale } from '../core/money';

type Row = Record<string, unknown>;

/** A tone's ink (text and icons in that tone); none → the ordinary ink. */
export const toneInk = (tone: string | null | undefined): string => (tone ? toneColors(toneOf(tone)).ink : theme.ink);

/** One cell's content: the icon by value (with its label), the status chip, or the text. */
export function CellValue({ col, row, textStyle, numberOfLines = 2 }: {
  col: ColDef;
  /** the row as DRAWN (a span listing's blanked cells are absent) */
  row: Row;
  textStyle?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const value = row[col.fieldId];
  if (value === undefined || value === null || value === '') {
    return <Text style={textStyle} numberOfLines={numberOfLines}>{cellText(value, col.valueLabels, col)}</Text>;
  }
  // a Bar: a block on a track at its offset (a trace's waterfall, a share, a progress)
  if (col.dataType === 'bar') {
    const bar = barGeometry(value);
    if (!bar) return null;
    return (
      <View style={styles.barTrack} accessible accessibilityRole="image" accessibilityLabel={bar.label}>
        <View style={[styles.barBlock, { left: `${bar.left}%`, width: `${bar.width}%`, backgroundColor: bar.tone ? toneColors(toneOf(bar.tone)).ink : theme.primary }]} />
      </View>
    );
  }
  const look = cellLook(col, row);
  if (look.kind === 'icon') {
    const ink = toneInk(look.icon.tone);
    return (
      <View style={styles.iconCell} accessible accessibilityLabel={look.icon.label}>
        <Icon source={materialIconOf(look.icon.icon) ?? 'circle-small'} size={18} color={ink} />
        <Text style={[textStyle, styles.iconLabel]} numberOfLines={1}>{look.icon.label}</Text>
      </View>
    );
  }
  // a @Lookup column draws the row's label (labelPath), the id stays the value
  const text = cellText(lookupCellValue(row, col, value), col.valueLabels, col);
  if (look.kind === 'chip') return <StatusChip label={text} tone={look.tone} />;
  return (
    <Text style={[textStyle, look.tone ? { color: toneInk(look.tone), fontWeight: '600' } : null]} numberOfLines={numberOfLines}>
      {text}
    </Text>
  );
}

/** A toned row's look: the coloured left edge and the light wash of `@RowStatus`. */
export function rowToneStyle(tone: string | null | undefined): StyleProp<ViewStyle> {
  if (!tone) return null;
  const { background, ink } = toneColors(toneOf(tone));
  return { borderLeftWidth: 4, borderLeftColor: ink, backgroundColor: background };
}

/** A span group's first row (not the page's first): a stronger rule above it. */
export const groupStartStyle = (): ViewStyle => ({ borderTopWidth: 2, borderTopColor: theme.border });

/**
 * The summary band (§3): one line per `lines[]` — its label emphasised, then «Label value» per
 * value — a light, always-visible band named "Summary" for a screen reader (not a live region).
 */
export function SummaryBand({ lines, bottom }: { lines: SummaryLine[]; bottom?: boolean }) {
  if (lines.length === 0) return null;
  const name = backofficeTexts(uiLocale()).summary;
  return (
    <View style={[styles.band, bottom ? styles.bandBottom : styles.bandTop]} accessible accessibilityLabel={name}
      accessibilityHint={lines.map((l) => [l.label, l.values.map(summaryValueLabel).join(', ')].filter(Boolean).join(': ')).join('; ')}>
      {lines.map((line, i) => (
        <View key={i} style={styles.bandLine}>
          {!!line.label && <Text style={styles.bandLineLabel}>{line.label}</Text>}
          {line.values.map((v, j) => (
            <Text key={j} style={styles.bandValue}>
              {!!v.label && <Text style={styles.bandValueLabel}>{`${v.label} `}</Text>}
              <Text style={[styles.bandValueText, v.tone ? { color: toneInk(v.tone) } : null]}>{v.text}</Text>
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  iconCell: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  barTrack: { position: 'relative', height: 10, minWidth: 64, alignSelf: 'stretch', borderRadius: 4, backgroundColor: theme.divider },
  barBlock: { position: 'absolute', top: 0, bottom: 0, minWidth: 2, borderRadius: 4 },
  iconLabel: { flexShrink: 1 },
  band: {
    marginHorizontal: 16,
    paddingHorizontal: dense(12),
    paddingVertical: dense(8),
    gap: 2,
    borderRadius: theme.radiusSm,
    backgroundColor: theme.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
  },
  bandTop: { marginBottom: dense(8) },
  bandBottom: { marginTop: dense(8) },
  bandLine: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2, alignItems: 'baseline' },
  bandLineLabel: { fontSize: 12, fontWeight: '700', color: theme.ink },
  bandValue: { fontSize: 12 },
  bandValueLabel: { color: theme.muted },
  bandValueText: { color: theme.ink, fontWeight: '600' },
}));
