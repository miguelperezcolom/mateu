/** The rows a tree grid shows. A row is told apart by its `id` — so the branches the user opened stay
 *  open when an answer brings the rows again — and by its position where rows carry none. */
type Row = Record<string, unknown>;
export interface TreeRow { row: Row; depth: number; key: string; hasChildren: boolean }

const opened = new WeakMap<object, Map<string, Set<string>>>();
/** The branches open in one tree grid of one view: kept outside the component, which may be remounted. */
export function openBranchesOf(view: object, grid: string): Set<string> {
  let grids = opened.get(view);
  if (!grids) opened.set(view, (grids = new Map()));
  let open = grids.get(grid);
  if (!open) grids.set(grid, (open = new Set()));
  return open;
}

export function visibleTreeRows(rows: Row[], expanded: ReadonlySet<string>, path = '', depth = 0): TreeRow[] {
  return rows.flatMap((row, i) => {
    const id = row['id'];
    const key = id === undefined || id === null ? `${path}${i}` : `#${String(id)}`;
    const kids = Array.isArray(row['children']) ? (row['children'] as Row[]) : [];
    const self = { row, depth, key, hasChildren: kids.length > 0 };
    return expanded.has(key) ? [self, ...visibleTreeRows(kids, expanded, `${path}${i}.`, depth + 1)] : [self];
  });
}
