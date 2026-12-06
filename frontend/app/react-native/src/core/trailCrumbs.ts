/**
 * The TRAIL as a breadcrumb (navigation in depth, phase 2): the server sends, in the data of the
 * fragment that draws a page, one entry per level of the path the user navigated (`_trail`:
 * `{route, label?, kind}`, outermost first — Java RouteTrail). This turns it into crumbs, by the rule
 * every renderer shares (conformance/client/trail-crumbs.json):
 *
 * - a level's text is its `label`; for the CURRENT (last) level without one, the page's own title;
 *   else the title seen earlier at that route this session; else its last segment, decoded (its id);
 * - every crumb but the last links to its level's route; fewer than two levels draw nothing;
 * - when the shell's menu holds the first level's exact route, that crumb becomes the menu path.
 *
 * Pure (the cache is a module map the session fills): used by the React Native page and by the
 * React renderers (Primer, UI5, SLDS), which reuse this core.
 */

/** The reserved data key the trail travels under (Java RouteTrail.KEY). */
export const TRAIL_KEY = '_trail';

export interface TrailLevel {
  route: string;
  label?: string | null;
  kind?: string;
  /** Records of this level the server named itself (a GeneralOverview's): the level switcher's
   *  `declared` lines — kept as they came (core/levelSwitcher). */
  siblings?: { route: string; label?: string | null }[] | null;
}

export interface TrailCrumb {
  text: string;
  /** Absent on the last crumb: where the user is links nowhere. */
  route?: string;
}

/** A route as the trail compares it: leading slash, no trailing one, no query. */
export function normTrailRoute(route: string | null | undefined): string {
  const path = String(route ?? '').split(/[?#]/)[0].replace(/\/+$/, '');
  return path.startsWith('/') ? path : '/' + path;
}

/** The trail a view's data carries, or [] (absent, not a list, or entries without a route). */
export function trailOf(data: unknown): TrailLevel[] {
  const raw = data && typeof data === 'object' ? (data as Record<string, unknown>)[TRAIL_KEY] : undefined;
  if (!Array.isArray(raw)) return [];
  return raw.filter((e): e is TrailLevel => !!e && typeof e === 'object' && typeof (e as TrailLevel).route === 'string');
}

// The title of every page shown this session, by route: what names a level the server could not
// name cheaply on a deep link (decision 3 of design/navigation-in-depth.md).
const seenTitles = new Map<string, string>();

/** Remembers the title a page showed at `route` (blank titles are ignored). */
export function noteTitleSeen(route: string | null | undefined, title: string | null | undefined): void {
  const text = String(title ?? '').trim();
  if (!route || !text) return;
  seenTitles.set(normTrailRoute(route), text);
}

/** The titles seen so far (route → title), for the corpus runner and tests. */
export function seenTitlesSnapshot(): Record<string, string> {
  return Object.fromEntries(seenTitles);
}

/** Forgets every title seen (a new session; tests). */
export function clearSeenTitles(): void {
  seenTitles.clear();
}

const blank = (s: unknown) => typeof s !== 'string' || s.trim() === '';

function lastSegment(route: string): string {
  const segments = normTrailRoute(route).split('/').filter(Boolean);
  const last = segments[segments.length - 1] ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/**
 * The crumbs of `trail`. `pageTitle` names the current level when it has no label; `seen` (route →
 * title) is the session's memory — the module cache when omitted.
 */
export function trailCrumbs(
  trail: TrailLevel[] | null | undefined,
  pageTitle?: string | null,
  seen?: Record<string, string>,
): TrailCrumb[] {
  const levels = trail ?? [];
  if (levels.length < 2) return [];
  const remembered = (route: string) => {
    const key = normTrailRoute(route);
    if (seen) {
      for (const [r, t] of Object.entries(seen)) if (normTrailRoute(r) === key && !blank(t)) return t.trim();
      return undefined;
    }
    return seenTitles.get(key);
  };
  return levels.map((level, i) => {
    const last = i === levels.length - 1;
    const text = !blank(level.label)
      ? String(level.label).trim()
      : (last && !blank(pageTitle) ? String(pageTitle).trim() : undefined)
        ?? remembered(level.route)
        ?? lastSegment(level.route);
    return last ? { text } : { text, route: level.route };
  });
}

interface MenuOptionLike {
  label?: string;
  caption?: string;
  route?: string;
  submenus?: MenuOptionLike[];
  separator?: boolean;
  remote?: boolean;
}

/** The menu path (groups, then the entry) to exactly `route`, or null when the menu does not hold it. */
export function menuPathTo(menu: unknown, route: string): TrailCrumb[] | null {
  const wanted = normTrailRoute(route);
  const walk = (options: unknown, groups: TrailCrumb[]): TrailCrumb[] | null => {
    for (const option of Array.isArray(options) ? (options as MenuOptionLike[]) : []) {
      if (!option || option.separator) continue;
      const label = String(option.label ?? option.caption ?? '').trim();
      if (option.submenus?.length) {
        const found = walk(option.submenus, label ? [...groups, { text: label }] : groups);
        if (found) return found;
        continue;
      }
      if (option.route && option.route !== '/' && normTrailRoute(option.route) === wanted) {
        return [...groups, { text: label || lastSegment(wanted), route }];
      }
    }
    return null;
  };
  return walk(menu, []);
}

/**
 * The crumbs a page draws from its trail, with the shell's menu path in place of the first level when
 * the menu holds that exact route. [] when the trail has fewer than two levels.
 */
export function pageTrailCrumbs(
  trail: TrailLevel[] | null | undefined,
  pageTitle: string | null | undefined,
  menu?: unknown,
): TrailCrumb[] {
  const crumbs = trailCrumbs(trail, pageTitle);
  if (crumbs.length === 0 || !trail) return crumbs;
  // the page names its own level for the next time it is an ancestor
  const current = crumbs[crumbs.length - 1];
  if (!blank(pageTitle)) noteTitleSeen(trail[trail.length - 1].route, pageTitle);
  else if (!blank(trail[trail.length - 1].label)) noteTitleSeen(trail[trail.length - 1].route, current.text);
  const prefix = menu ? menuPathTo(menu, trail[0].route) : null;
  return prefix && prefix.length > 0 ? [...prefix, ...crumbs.slice(1)] : crumbs;
}
