import React from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import { Text } from '../ui/Text';
import Svg, { Circle, Line, Path, Polygon, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { chartMarks, radarGeometry, trendPaths, type ChartMark } from './chartGeometry';
import { chartPointParameters, REST, SERIES_DARK, SERIES_LIGHT } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/chartSeries.ts';
import { cssToRn } from '../core/cssStyle';
import { theme, themed } from '../theme';
import { chartTextAlternative, formatTick } from '../core/uxRules';

/** ChartDto renderer (bar/line/pie families) on react-native-svg — same palette-by-index
 *  approach as the other native renderers; unknown chart types fall back to bars. */

// the web's series colours, in its order, light or dark as the app is (libs/mateu chartSeries.ts)
const colourAt = (i: number): string => (theme.scheme === 'dark' ? SERIES_DARK : SERIES_LIGHT)[i] ?? REST;

interface Dataset {
  label?: string;
  data?: number[];
}

interface Props {
  metadata: Record<string, unknown>;
  /** the component's inline style: its declared width/height (`width: 22rem; height: 240px`) */
  style?: string;
  /** with the chart's `actionId`: a bar, a point or a slice was pressed */
  onPoint?: (parameters: Record<string, unknown>) => void;
}

// the drawing's own coordinate space; the SVG scales to the width the chart really has
const W = 340;
const H = 200;
const PAD = 28;

export function ChartRenderer({ metadata, style, onPoint }: Props) {
  const chartType = String(metadata['chartType'] ?? 'bar');
  const chartData = (metadata['chartData'] as Record<string, unknown>) ?? {};
  const labels = (chartData['labels'] as string[]) ?? [];
  const datasets = ((chartData['datasets'] as Dataset[]) ?? []).filter((d) => (d.data?.length ?? 0) > 0);
  if (datasets.length === 0) return null;

  const isPie = chartType === 'pie' || chartType === 'doughnut' || chartType === 'polarArea';
  const isRadar = chartType === 'radar';
  const isLine = chartType === 'line' || chartType === 'scatter';
  // a declared width is kept (bounded by the screen): four 22rem charts in a wrapping row each
  // take their own 22rem — they used to be fixed 340px drawings overflowing equal cells
  const declared = cssToRn(style ?? '', CHART_BOX);
  // a declared height is the box's; with none said, its proportion and no more than 20rem
  const height = typeof declared['height'] === 'number' ? (declared['height'] as number) : undefined;
  const box = [styles.box, height !== undefined ? { height } : null, typeof declared['width'] === 'number' || typeof declared['width'] === 'string' ? { width: declared['width'] as DimensionValue } : styles.boxFill, { maxWidth: '100%' as const }];

  const max = Math.max(0, ...datasets.flatMap((d) => d.data ?? []));
  const canvas = height !== undefined ? styles.canvasFill : styles.canvas;
  const press = onPoint && metadata['actionId']
    ? (dataset: number, index: number) => {
      const parameters = chartPointParameters(chartData, dataset, index);
      if (parameters) onPoint(parameters);
    }
    : undefined;
  const marks = isRadar ? [] : chartMarks(chartType, labels.length, datasets, W, H, PAD);
  // a screen reader sees one image: its points are that image's actions
  const actions = press
    ? marks.map((m) => ({
      name: `${m.dataset}:${m.index}`,
      label: [labels[m.index] ?? `${m.index + 1}`, datasets.length > 1 ? datasets[m.dataset]?.label : null, String(datasets[m.dataset]?.data?.[m.index])].filter(Boolean).join(', '),
    }))
    : undefined;
  return (
    // RN-11: the chart is an image to a screen reader — it gets a text alternative that carries
    // the data (WCAG 1.1.1), and sighted users get the scale (the top value) the bars are read against.
    <View style={box} accessible accessibilityRole="image" accessibilityLabel={chartTextAlternative(labels, datasets, isPie || isRadar)}
      accessibilityActions={actions}
      onAccessibilityAction={press ? (e) => {
        const [dataset, index] = e.nativeEvent.actionName.split(':').map(Number);
        press(dataset, index);
      } : undefined}>
      {!isPie && !isRadar && <Text style={styles.yMax} importantForAccessibility="no">{formatTick(max)}</Text>}
      {isPie ? <PieChart marks={marks} doughnut={chartType === 'doughnut'} canvas={canvas} press={press} />
        : isRadar ? <RadarChart labels={labels} datasets={datasets} canvas={canvas} />
          : isLine ? <LineChart marks={marks} canvas={canvas} press={press} /> : <BarChart marks={marks} canvas={canvas} press={press} />}
      {!isPie && !isRadar && (
        <View style={styles.xLabels}>
          {labels.map((l, i) => (
            <Text key={i} style={styles.xLabel} numberOfLines={1}>{l}</Text>
          ))}
        </View>
      )}
      {(isPie || datasets.length > 1) && <View style={styles.legend}>
        {(isPie ? labels : datasets.map((d) => d.label ?? '')).map((entry, i) =>
          entry ? (
            <View key={i} style={styles.legendItem}>
              <View style={[styles.legendSwatch, { backgroundColor: colourAt(i) }]} />
              <Text style={styles.legendText}>{entry}</Text>
            </View>
          ) : null,
        )}
      </View>}
    </View>
  );
}

type Press = ((dataset: number, index: number) => void) | undefined;
type Canvas = { width: '100%' };
interface MarksProps { marks: ChartMark[]; canvas: Canvas; press: Press }

const pressOf = (press: Press, m: ChartMark) => (press ? () => press(m.dataset, m.index) : undefined);

function BarChart({ marks, canvas, press }: MarksProps) {
  return (
    <View style={canvas}><Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
      <Path d={`M${PAD} 0 V${H - PAD} H${W}`} stroke={theme.border} strokeWidth={1} fill="none" />
      {marks.map((m) => m.kind === 'bar' && (
        <Rect key={`${m.dataset}-${m.index}`} x={m.x} y={m.y} width={m.width} height={m.height} fill={colourAt(m.dataset)} rx={3} onPress={pressOf(press, m)} />
      ))}
    </Svg></View>
  );
}

function LineChart({ marks, canvas, press }: MarksProps) {
  const points = marks.filter((m): m is Extract<ChartMark, { kind: 'point' }> => m.kind === 'point');
  const series = [...new Set(points.map((p) => p.dataset))];
  return (
    <View style={canvas}><Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
      <Path d={`M${PAD} 0 V${H - PAD} H${W}`} stroke={theme.border} strokeWidth={1} fill="none" />
      {series.map((di) => (
        <Polyline key={di} points={points.filter((p) => p.dataset === di).map((p) => `${p.x},${p.y}`).join(' ')} stroke={colourAt(di)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />
      ))}
      {/* a line of one value is only its point */}
      {points.length === series.length && points.map((p) => <Circle key={`o${p.dataset}`} cx={p.x} cy={p.y} r={4} fill={colourAt(p.dataset)} />)}
      {/* what a finger hits: wider than the line */}
      {!!press && points.map((p) => <Circle key={`${p.dataset}-${p.index}`} cx={p.x} cy={p.y} r={14} fill="transparent" onPress={pressOf(press, p)} />)}
    </Svg></View>
  );
}

function PieChart({ marks, doughnut, canvas, press }: MarksProps & { doughnut: boolean }) {
  return (
    <View style={canvas}><Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
      {marks.map((m) => m.kind === 'slice' && (
        <Path key={m.index} d={m.path} fill={colourAt(m.index)} stroke={theme.white} strokeWidth={2} onPress={pressOf(press, m)} />
      ))}
      {doughnut && <Circle cx={W / 2} cy={H / 2} r={(Math.min(W, H) / 2 - 8) * 0.55} fill={theme.white} />}
    </Svg></View>
  );
}

/** A radar: one spoke per label, the guide rings, one translucent polygon per dataset. */
function RadarChart({ labels, datasets, canvas }: { labels: string[]; datasets: Dataset[]; canvas: Canvas }) {
  const cx = W / 2;
  const cy = H / 2;
  const r = H / 2 - 22;
  const g = radarGeometry(labels.length, datasets.map((d) => d.data ?? []), cx, cy, r);
  return (
    <View style={canvas}><Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
      {g.rings.map((points, i) => <Polygon key={`r${i}`} points={points} stroke={theme.border} strokeWidth={1} fill="none" />)}
      {g.spokes.map((p, i) => <Line key={`s${i}`} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={theme.border} strokeWidth={1} />)}
      {g.polygons.map((points, i) => (
        <Polygon key={`p${i}`} points={points} stroke={colourAt(i)} strokeWidth={2} fill={colourAt(i)} fillOpacity={0.18} />
      ))}
      {g.spokes.map((p, i) => (
        <SvgText key={`l${i}`} x={cx + (p.x - cx) * 1.12} y={cy + (p.y - cy) * 1.12 + 4} fontSize={11} fill={theme.faint}
          textAnchor={Math.abs(p.x - cx) < 4 ? 'middle' : p.x > cx ? 'start' : 'end'}>
          {labels[i] ?? ''}
        </SvgText>
      ))}
    </Svg></View>
  );
}

/** A TrendChart (the web's mateu-trend-chart): one series as a line, area-filled when `area`. */
export function TrendLine({ values, color, area }: { values: number[]; color: string; area: boolean }) {
  const paths = trendPaths(values, W, 80, 4);
  if (!paths) return null;
  return (
    <View style={styles.trendCanvas}><Svg width="100%" height="100%" viewBox={`0 0 ${W} 80`} preserveAspectRatio="none">
      {area && <Path d={paths.area} fill={color} fillOpacity={0.12} />}
      <Path d={paths.line} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </Svg></View>
  );
}

const CHART_BOX = new Set(['width', 'max-width', 'height']);

const styles = themed(() => StyleSheet.create({
  box: { alignItems: 'center', paddingVertical: 8 },
  boxFill: { width: W },
  canvas: { width: '100%', aspectRatio: W / H, maxHeight: 320 },
  canvasFill: { width: '100%', flex: 1 },
  trendCanvas: { width: '100%', height: 64 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8, justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendSwatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontSize: 12, color: theme.muted },
  xLabels: { flexDirection: 'row', width: '100%', paddingLeft: `${(PAD / W) * 100}%`, marginTop: 2 },
  xLabel: { flex: 1, fontSize: 11, color: theme.faint, textAlign: 'center' },
  yMax: { alignSelf: 'flex-start', fontSize: 11, color: theme.faint, marginBottom: 2 },
}));
