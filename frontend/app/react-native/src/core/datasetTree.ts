/**
 * A listing's rows as a dataset to navigate — flat or hierarchical, the same contract: rows, each
 * with its optional `children` (a collection-detail page's `list` slot, a tree listing). Pure on
 * purpose: the React Native renderer and the React web renderers (Primer, SAP UI5, SLDS) share it.
 * The rules are libs/mateu's `infra/ui/tree/datasetTree.ts` (the web reference): which rows are
 * on screen, which row is the selected one, which groups a selection opens, and what a key does on
 * a focused node (the WAI-ARIA tree pattern).
 */
import { rowPressOf, rowRouteOf, type RowOpen, type RowRouteScope } from './rowOpen.ts';

type Dict = Record<string, unknown>;

/** Whether a row has a next level (records always serialize `children: []` — a leaf). */
export function treeChildrenOf(row: Dict | null | undefined): Dict[] {
  const kids = row?.['children'];
  return Array.isArray(kids) ? (kids as Dict[]).filter((k) => !!k && typeof k === 'object') : [];
}

/** The listing's own data in a page's data (`data[<listing id>]`), else the data as it came. */
export function ownListingData(data: unknown, listingId: string): unknown {
  const d = data as Dict | null;
  if (d && typeof d === 'object' && !Array.isArray(d) && listingId) {
    const own = d[listingId] as Dict | undefined;
    if (own && typeof own === 'object' && 'page' in own) return own;
  }
  return data;
}

/** Whether a page's data carries this listing's rows (then a re-render brings fresh rows). */
export function carriesListingRows(data: unknown, listingId: string): boolean {
  const d = data as Dict | null;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  const own = d[listingId] as Dict | undefined;
  return !!own && typeof own === 'object' && 'page' in own;
}

/** Strips slashes at both ends, and a query. */
const trimRoute = (r: string): string => r.split('?')[0].replace(/^\/+|\/+$/g, '');

/**
 * The row on screen that is the selected one: the one whose id is the page's `_selectedId` (a
 * collection-detail page re-renders with it), else — a listing opening rows by `rowRoute` — the one
 * whose route is the route on screen (mount-relative or with the mount in front).
 */
export function isSelectedRow(row: Dict, ctx: { selectedId?: unknown; open?: RowOpen; currentRoute?: string; scope?: RowRouteScope }): boolean {
  if (row['__mateuGroup']) return false;
  const selected = ctx.selectedId;
  if (selected !== undefined && selected !== null && selected !== '') {
    return row['id'] !== undefined && row['id'] !== null && String(row['id']) === String(selected);
  }
  if (ctx.open?.kind === 'route' && ctx.currentRoute) {
    // the template reads the listing's scopes too (`${route.x}`); a relative one (`./${row.id}`) is
    // compared by its tail, like a bare one
    const route = rowRouteOf(ctx.open.template, row, ctx.scope ?? {});
    if (!route) return false;
    const r = trimRoute(route);
    const current = trimRoute(ctx.currentRoute);
    return !!r && (current === r || current.endsWith('/' + r));
  }
  return false;
}

/** Whether pressing a row opens it (a group node — `viewable: false` — only expands/collapses). */
export const rowOpens = (open: RowOpen | undefined, row: Dict): boolean => !!rowPressOf(open, row);

/** A stable key for a node: its id when it has one, else its place (`/0/2`). */
export function nodeKeyOf(row: Dict, path: string): string {
  const id = row['id'];
  return id !== undefined && id !== null && id !== '' ? 'id:' + String(id) : 'pos:' + path;
}

/** The keys of the groups leading to the first row that matches (to reveal a selected node). */
export function ancestorKeysOf(rows: Dict[], matches: (row: Dict) => boolean): string[] {
  const find = (items: Dict[], path: string, trail: string[]): string[] | undefined => {
    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const p = path + '/' + i;
      if (matches(row)) return trail;
      const kids = treeChildrenOf(row);
      if (kids.length) {
        const found = find(kids, p, [...trail, nodeKeyOf(row, p)]);
        if (found) return found;
      }
    }
    return undefined;
  };
  return find(rows ?? [], '', []) ?? [];
}

/** A node on screen, in reading order. */
export interface VisibleNode {
  key: string;
  /** 1-based, as aria-level wants it. */
  level: number;
  parentKey?: string;
  hasChildren: boolean;
  expanded: boolean;
}

/** The nodes on screen, in order: a collapsed group hides its descendants. */
export function visibleNodes(rows: Dict[], collapsed: ReadonlySet<string>): (VisibleNode & { row: Dict })[] {
  const out: (VisibleNode & { row: Dict })[] = [];
  const walk = (items: Dict[], level: number, parentKey: string | undefined, path: string) => {
    items.forEach((row, i) => {
      const p = path + '/' + i;
      const key = nodeKeyOf(row, p);
      const kids = treeChildrenOf(row);
      const expanded = kids.length > 0 && !collapsed.has(key);
      out.push({ row, key, level, parentKey, hasChildren: kids.length > 0, expanded });
      if (expanded) walk(kids, level + 1, key, p);
    });
  };
  walk(rows ?? [], 1, undefined, '');
  return out;
}

/** What a key press on a focused node does (WAI-ARIA tree view pattern). */
export type TreeKeyEffect =
  | { kind: 'focus'; key: string }
  | { kind: 'expand'; key: string }
  | { kind: 'collapse'; key: string }
  | { kind: 'open'; key: string }
  | { kind: 'none' };

/**
 * Up/Down move; Right expands a closed group, moves into an open one; Left collapses an open group,
 * moves to the parent otherwise; Home/End go to the ends; Enter (and Space) open the node.
 */
export function treeKeyEffect(nodes: VisibleNode[], focusedKey: string, key: string): TreeKeyEffect {
  const i = nodes.findIndex((n) => n.key === focusedKey);
  if (i < 0) return { kind: 'none' };
  const cur = nodes[i];
  const focus = (n: VisibleNode | undefined): TreeKeyEffect => (n ? { kind: 'focus', key: n.key } : { kind: 'none' });
  switch (key) {
    case 'ArrowDown': return focus(nodes[i + 1]);
    case 'ArrowUp': return focus(nodes[i - 1]);
    case 'Home': return i > 0 ? focus(nodes[0]) : { kind: 'none' };
    case 'End': return i < nodes.length - 1 ? focus(nodes[nodes.length - 1]) : { kind: 'none' };
    case 'ArrowRight':
      if (!cur.hasChildren) return { kind: 'none' };
      return cur.expanded ? focus(nodes[i + 1]) : { kind: 'expand', key: cur.key };
    case 'ArrowLeft':
      if (cur.hasChildren && cur.expanded) return { kind: 'collapse', key: cur.key };
      return cur.parentKey ? { kind: 'focus', key: cur.parentKey } : { kind: 'none' };
    case 'Enter':
    case ' ':
      return { kind: 'open', key: cur.key };
    default:
      return { kind: 'none' };
  }
}

/** The row a `view` carries: the row without its subtree (the server reads its id). */
export function withoutChildren(row: Dict): Dict {
  const { children: _c, ...rest } = row;
  return rest;
}
