/**
 * Whole-row press on a listing (decision U1, the same rule as the web's libs/mateu rowOpen.ts and
 * Redwood's isDisplayColumn): a NAVIGABLE row — one whose listing declares a `rowRoute`, or whose
 * first column carries `actionId: "view"` — opens its record wherever it is pressed. The cells
 * with a press of their own (the selection box, inline editors, buttons, links, menus, components,
 * any column with its own actionId) keep it: they are drawn as their own touchables, so a press
 * there never reaches the row.
 */

type Dict = Record<string, unknown>;

export const ROW_OPEN_ACTION_ID = 'view';

const DISPLAY_DATA_TYPES = ['action', 'actionGroup', 'menu', 'component', 'link', 'button'];
const DISPLAY_STEREOTYPES = ['button', 'link', 'html'];

/** How a row opens: by route, or by running the `view` action with the row. */
export type RowOpen = { kind: 'route'; template: string } | { kind: 'action'; actionId: string };

/** The listing is navigable when it declares a rowRoute (wins) or a column carries `view`. */
export function rowOpenOf(rowRoute: unknown, columnMetas: Dict[]): RowOpen | undefined {
  if (typeof rowRoute === 'string' && rowRoute) return { kind: 'route', template: rowRoute };
  if (columnMetas.some((c) => c?.['actionId'] === ROW_OPEN_ACTION_ID)) {
    return { kind: 'action', actionId: ROW_OPEN_ACTION_ID };
  }
  return undefined;
}

/** A column whose cells have a press of their own, so pressing one never opens the row. */
export function isDisplayColumn(c: Dict | undefined | null): boolean {
  if (!c) return true;
  if (c['editable'] === true) return true;
  const dataType = typeof c['dataType'] === 'string' ? (c['dataType'] as string) : '';
  const stereotype = typeof c['stereotype'] === 'string' ? (c['stereotype'] as string) : '';
  if (dataType && DISPLAY_DATA_TYPES.includes(dataType)) return true;
  if (stereotype && DISPLAY_STEREOTYPES.includes(stereotype)) return true;
  const actionId = c['actionId'];
  return typeof actionId === 'string' && !!actionId && actionId !== ROW_OPEN_ACTION_ID;
}

/** The action a display cell runs when pressed (its own actionId, with the row), or '' when it has
 *  none — then the cell is just inert, it still must not open the row. */
export function cellActionOf(c: Dict | undefined | null): string {
  const actionId = c?.['actionId'];
  return typeof actionId === 'string' && actionId !== ROW_OPEN_ACTION_ID ? actionId : '';
}

/** The scopes a row route reads besides the row: the listing's `state` and `data`, and `route` (the
 *  path parameters of every level of the route on screen — the view data's `_routeParams`). */
export interface RowRouteScope { state?: Dict; data?: Dict; route?: Dict }

const valueAt = (root: unknown, path: string[]): unknown => {
  let v: unknown = root;
  for (const k of path) v = v && typeof v === 'object' ? (v as Dict)[k] : undefined;
  return v;
};

const placeholderValue = (expr: string, row: Dict, scope: RowRouteScope): unknown => {
  const m = /^\s*(row|state|data|route)((?:\.[A-Za-z0-9_$]+)+)\s*$/.exec(expr);
  if (!m) return undefined;
  const path = m[2].slice(1).split('.');
  const data = scope.data ?? {};
  const roots: Dict = {
    row,
    state: scope.state ?? {},
    data,
    route: scope.route ?? (data['_routeParams'] as Dict | undefined) ?? {},
  };
  return valueAt(roots[m[1]], path);
};

const textOf = (v: unknown): string =>
  v && typeof v === 'object' && 'value' in (v as Dict) ? String((v as Dict)['value']) : String(v);

/**
 * Where a click on a row goes (conformance/client/row-routes.json — the same rule as the web's
 * rowRoute.ts, Redwood's content.mjs and IntelliJ's RowOpen): the template interpolated against
 * the row and the listing's scopes, then resolved against the route on screen. `./x` / `../x` go
 * UNDER the current route (a directory; its query dropped; never above the mount root), `/x` and a
 * bare `x` are mount-relative, a whole URL is left as it is. Values are path segments
 * (percent-encoded) unless the template is ONE placeholder. A missing/empty value, or a dot segment
 * that comes from a value, gives no route: better to do nothing than to land somewhere wrong.
 * Returns the mount-relative route without a leading `/`, or the URL.
 */
export function rowRouteOf(template: string, row: Dict, scope: RowRouteScope = {}, current = ''): string | undefined {
  if (!template || !row) return undefined;
  const whole = /^\s*\$\{[^}]*\}\s*$/.test(template);
  let unresolved = false;
  const resolved = template.replace(/\$\{([^}]*)\}/g, (_m, expr: string) => {
    const v = placeholderValue(expr, row, scope);
    if (v === undefined || v === null || v === '') { unresolved = true; return ''; }
    return whole ? textOf(v).trim() : encodeURIComponent(textOf(v));
  });
  if (unresolved || resolved.includes('${')) return undefined;
  if (isExternalRoute(resolved)) return resolved.trim();
  // the relative prefix is the TEMPLATE's own (`./`, `../`): a value never moves the route up
  const literal = template.trim();
  const prefix = /^(?:\.\.?(?:\/|$))+/.exec(literal)?.[0] ?? '';
  let rest = resolved.trim().slice(prefix.length);
  const q = rest.search(/[?#]/);
  const query = q >= 0 ? rest.slice(q) : '';
  rest = q >= 0 ? rest.slice(0, q) : rest;
  const restSegments = rest.split('/').filter((x) => x !== '');
  if (restSegments.some((x) => x === '.' || x === '..')) return undefined;
  let base: string[] = [];
  if (prefix) {
    base = current.split(/[?#]/)[0].split('/').filter((x) => x !== '');
    for (const step of prefix.split('/')) {
      if (step === '..') base.pop();
    }
  }
  return [...base, ...restSegments].join('/') + query;
}

/** Whether a route leaves the app: it carries a scheme (`https://…`, `mailto:`, a refused
 *  `javascript:`) or is protocol-relative (`//host`). Same rule as the web's isExternalRoute. */
export function isExternalRoute(route: string): boolean {
  const r = route.trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(r) || r.startsWith('//');
}

/** The row fields a `rowRoute` needs beyond the visible columns (`people/${row.id}` → `id`): a row
 *  fetched from a source carries only the columns, and nobody declares an id column — without them
 *  the route never resolved and a tap on the row did nothing (the web's rowRouteFields). */
export function rowRouteFields(template: unknown): string[] {
  if (typeof template !== 'string' || !template) return [];
  return [...new Set([...template.matchAll(/\$\{\s*row\.([A-Za-z0-9_]+)/g)].map((m) => m[1]))];
}

/** What pressing this row does, or undefined (group marker, `viewable: false`, unresolved route). */
export type RowPress =
  | { kind: 'route'; route: string }
  | { kind: 'url'; url: string }
  | { kind: 'action'; actionId: string; parameters: Dict };

export function rowPressOf(
  open: RowOpen | undefined, row: Dict | null | undefined, scope: RowRouteScope = {}, current = '',
): RowPress | undefined {
  if (!open || !row || row['__mateuGroup'] || row['viewable'] === false) return undefined;
  if (open.kind === 'route') {
    const route = rowRouteOf(open.template, row, scope, current);
    if (!route) return undefined;
    // a whole URL (`${row.imageLarge}`) is opened by the OS (browser), never as a route of the UI;
    // a protocol-relative one is read as https
    return isExternalRoute(route) ? { kind: 'url', url: route.startsWith('//') ? 'https:' + route : route } : { kind: 'route', route };
  }
  return { kind: 'action', actionId: open.actionId, parameters: { ...row } };
}

/** The accessible name of a pressable row: what it opens. */
export function rowOpenLabel(primaryText: string): string {
  return primaryText ? `Open ${primaryText}` : 'Open';
}
