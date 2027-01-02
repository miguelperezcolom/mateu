// The geometry of the hand-drawn charts (pure, tested by node's runner).

/** A single series as an SVG polyline path, and the closed path that fills the area under it
 *  (the web's mateu-trend-chart: line, optionally area-filled at low opacity). */
export function trendPaths(values: number[], w: number, h: number, pad = 4): { line: string; area: string } | null {
  const v = values.filter((n) => Number.isFinite(n));
  if (v.length === 0) return null;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const span = max - min || 1;
  const step = v.length > 1 ? (w - pad * 2) / (v.length - 1) : 0;
  const pts = v.map((n, i) => [pad + i * step, h - pad - ((n - min) / span) * (h - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${h - pad} L${pts[0][0].toFixed(1)} ${h - pad} Z`;
  return { line, area };
}

/**
 * A radar chart: one spoke per label, starting at 12 o'clock, clockwise; each dataset a polygon
 * whose vertex on a spoke is its value over the largest value. `rings` concentric guide polygons.
 */
export function radarGeometry(axes: number, datasets: number[][], cx: number, cy: number, r: number, rings = 4): {
  spokes: { x: number; y: number }[];
  rings: string[];
  polygons: string[];
} {
  const n = Math.max(3, axes);
  const max = Math.max(1, ...datasets.flat().filter((x) => Number.isFinite(x)));
  const at = (i: number, f: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { x: cx + r * f * Math.cos(a), y: cy + r * f * Math.sin(a) };
  };
  const poly = (f: (i: number) => number) =>
    Array.from({ length: n }, (_, i) => at(i, f(i))).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  return {
    spokes: Array.from({ length: n }, (_, i) => at(i, 1)),
    rings: Array.from({ length: rings }, (_, k) => poly(() => (k + 1) / rings)),
    polygons: datasets.map((d) => poly((i) => Math.max(0, d[i] ?? 0) / max)),
  };
}

/** What of a chart can be pressed, in its own coordinates (`width` x `height`, `pad` for the axes):
 *  which series and which of its values each shape is (bars, the points of a line, slices). */
export type ChartMark = { dataset: number; index: number } & (
  | { kind: 'bar'; x: number; y: number; width: number; height: number }
  | { kind: 'point'; x: number; y: number }
  | { kind: 'slice'; path: string });

export function chartMarks(
  type: string,
  labels: number,
  datasets: { data?: number[] }[],
  width: number,
  height: number,
  pad: number,
): ChartMark[] {
  if (type === 'pie' || type === 'doughnut' || type === 'polarArea') {
    const values = datasets[0]?.data ?? [];
    const total = values.reduce((a, b) => a + b, 0) || 1;
    const cx = width / 2;
    const cy = height / 2;
    const r = Math.min(width, height) / 2 - 8;
    let angle = -Math.PI / 2;
    return values.map((v, index) => {
      // a whole circle cannot be one arc: it is drawn as two halves
      const sweep = (v / total) * Math.PI * 2;
      const at = (a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
      const path = sweep >= Math.PI * 2 - 1e-9
        ? `M${at(angle)} A${r} ${r} 0 1 1 ${at(angle + Math.PI)} A${r} ${r} 0 1 1 ${at(angle)} Z`
        : `M${cx} ${cy} L${at(angle)} A${r} ${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${at(angle + sweep)} Z`;
      angle += sweep;
      return { kind: 'slice' as const, dataset: 0, index, path };
    });
  }
  const max = Math.max(1, ...datasets.flatMap((d) => d.data ?? []));
  const rise = (v: number) => ((height - pad - 4) * v) / max;
  if (type === 'line' || type === 'scatter') {
    const n = Math.max(2, labels || datasets[0]?.data?.length || 0);
    const step = (width - pad - 8) / (n - 1);
    return datasets.flatMap((d, dataset) =>
      (d.data ?? []).map((v, index) => ({ kind: 'point' as const, dataset, index, x: pad + index * step, y: height - pad - rise(v) })));
  }
  const groups = labels || datasets[0]?.data?.length || 1;
  const group = (width - pad) / groups;
  const bar = Math.max(4, (group - 8) / datasets.length);
  return datasets.flatMap((d, dataset) =>
    (d.data ?? []).map((v, index) => ({
      kind: 'bar' as const, dataset, index,
      x: pad + index * group + 4 + dataset * bar, y: height - pad - rise(v), width: bar - 2, height: rise(v),
    })));
}
