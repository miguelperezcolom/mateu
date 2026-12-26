/**
 * The grid of a dashboard — a ResponsiveGrid holding KPI bands (Scoreboard) and tiles
 * (DashboardPanel) — laid out for the width it is given, the same in every renderer of this core:
 *
 * - the KPI band takes a full row, a tile its declared span;
 * - as many of the declared columns as fit at 16rem each, so a tile is never a sliver: one column on
 *   a phone. With no declared columns, up to three (four tiles go two and two);
 * - what is left of a row goes to its last tile: no tile alone beside an empty rest.
 */

type Json = Record<string, unknown>;

const MIN_TILE = 256;
const MAX_COLUMNS = 3;

const metaOf = (node: unknown): Json => ((node as Json | null | undefined)?.['metadata'] as Json | undefined) ?? {};
const spanOf = (v: unknown): number => Math.max(1, Math.floor(Number(v ?? 1)) || 1);

export interface TileGrid { columns: number; tiles: { span: number; rows: number }[] }

/** Undefined when the children are not a dashboard's: the grid is drawn as declared. */
export function tileGridOf(children: readonly unknown[], declaredColumns: number, width: number, gap = 16): TileGrid | undefined {
  const types = children.map((c) => metaOf(c)['type']);
  const tiles = types.filter((t) => t !== 'Scoreboard').length;
  if (!types.length || types.some((t) => t !== 'Scoreboard' && t !== 'DashboardPanel')) return undefined;
  const wanted = declaredColumns > 0 ? declaredColumns : tiles === 4 ? 2 : Math.max(1, Math.min(tiles, MAX_COLUMNS));
  const columns = Math.max(1, Math.min(wanted, Math.floor((width + gap) / (MIN_TILE + gap))));
  const placed = children.map((c, i) => {
    const m = metaOf(c);
    return types[i] === 'Scoreboard' ? { span: columns, rows: 1 } : { span: Math.min(columns, spanOf(m['colSpan'])), rows: columns === 1 ? 1 : spanOf(m['rowSpan']) };
  });
  // a tile over several rows leaves holes the next ones flow into: only plain rows are filled
  if (placed.every((t) => t.rows === 1)) {
    let used = 0;
    placed.forEach((tile, i) => {
      if (used + tile.span > columns) used = 0;
      used += tile.span;
      const next = placed[i + 1];
      if (!next || used + next.span > columns) {
        tile.span += columns - used;
        used = columns;
      }
    });
  }
  return { columns, tiles: placed };
}
