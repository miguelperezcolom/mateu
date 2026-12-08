/**
 * Tabs that are URLs: a tab with a route key (`@Tab(key = "gateways")`) is opened by the page URL
 * naming that key (`/vcns/7/gateways`), and selecting it pushes that URL.
 *
 * Nested strips: the keys are a SUFFIX of the record level, outermost first —
 * `/hotels/42/conditions/prices` opens `conditions` in the outer strip and `prices` in the strip
 * that tab holds. A strip knows its own keys and its `ancestors`: the keys of the tabs that hold it,
 * outermost first (a holding tab without a key is skipped).
 *
 * The port of libs/mateu infra/ui/tabRoutes.ts, pinned by conformance/client/tab-paths.json. Pure:
 * React Native and the React web renderers (Primer, UI5, SLDS) share it.
 */

type Key = string | undefined | null;

const segmentsOf = (pathname: string | undefined | null): string[] =>
  (pathname || '').split('?')[0].split('#')[0].split('/').filter((s) => s.length > 0);

/** `ancestors` sits in `segments` ending right before `at` (exclusive). */
const precededBy = (segments: string[], at: number, ancestors: string[]): boolean => {
  if (at - ancestors.length < 0) return false;
  for (let i = 0; i < ancestors.length; i++) {
    if (segments[at - ancestors.length + i] !== ancestors[i]) return false;
  }
  return true;
};

const keyed = (keys: Key[]): string[] => keys.filter((k): k is string => !!k);

/** Where the strip's tab suffix starts in `segments` (the whole length when the path has none). */
const suffixStart = (segments: string[], ancestors: string[], keys: string[]): number => {
  for (let i = segments.length - 1; i >= 0; i--) {
    if (keys.includes(segments[i]) && precededBy(segments, i, ancestors)) return i - ancestors.length;
  }
  if (ancestors.length) {
    for (let end = segments.length; end >= ancestors.length; end--) {
      if (precededBy(segments, end, ancestors)) return end - ancestors.length;
    }
  }
  return segments.length;
};

/** The index of the strip's tab the path names — the key ending the LAST `ancestors + key` — or -1. */
export const tabPathIndex = (pathname: string | undefined | null, ancestors: Key[], keys: Key[]): number => {
  const segments = segmentsOf(pathname);
  const outer = keyed(ancestors);
  for (let i = segments.length - 1; i >= 0; i--) {
    const index = keys.findIndex((key) => !!key && key === segments[i]);
    if (index >= 0 && precededBy(segments, i, outer)) return index;
  }
  return -1;
};

/**
 * The path that opens `key` of a strip held by the tabs `ancestors`: what comes before the strip's
 * tab suffix, then the ancestors, then the key (a deeper key goes with the one it replaces).
 */
export const tabPathRoute = (pathname: string | undefined | null, ancestors: Key[], keys: Key[], key: string): string => {
  const segments = segmentsOf(pathname);
  const outer = keyed(ancestors);
  const start = suffixStart(segments, outer, keyed(keys));
  return '/' + [...segments.slice(0, start), ...outer, key].join('/');
};

/**
 * Whether a component tree holds the form field `fieldId` (a FormField's metadata), at any depth —
 * through `children` AND through metadata records: a Card's content (every sub-form of a nested
 * level is one) travels as `metadata.content`, not as a child.
 */
const holdsField = (node: unknown, fieldId: string, depth = 0): boolean => {
  if (!node || typeof node !== 'object' || depth > 96) return false;
  if (Array.isArray(node)) return node.some((c) => holdsField(c, fieldId, depth + 1));
  const n = node as Record<string, unknown>;
  if (n['fieldId'] === fieldId && (n['type'] === 'FormField' || n['type'] === undefined)) return true;
  return Object.values(n).some((v) => v !== null && typeof v === 'object' && holdsField(v, fieldId, depth + 1));
};

/**
 * The index of the tab (a strip's children) holding the field `fieldId`, or -1 — so a rejected save
 * selects the tab of its first invalid field before focusing it (design/backoffice-components.md
 * A3). Each strip on the way asks for itself as it draws, so nested strips select outermost first.
 */
export const tabHoldingField = (tabs: unknown[], fieldId: string | null | undefined): number =>
  fieldId ? tabs.findIndex((t) => holdsField(t, fieldId)) : -1;
