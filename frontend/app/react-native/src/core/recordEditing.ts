/**
 * Editing a record across levels (design/backoffice-components.md A2/A5) — the client half every
 * renderer keeps the same (the Java reference: HostSaveIslands, BoundOverlays, LazyTabs):
 *
 * - a BOUND overlay (Dialog/Drawer `boundStatePath`): its footer's `bound-apply` / `bound-cancel`
 *   never reach the server — Apply writes the overlay content's form into the HOST's state under
 *   that path (`${path}-${key}`), Cancel just closes. Nothing persists until the host's own Save.
 * - ONE Save: a host's validated action posts, under `componentState._islands`, the state of every
 *   loaded island inside it that takes part in its save (its state carries `_hostSave` = the key).
 * - a LAZY tab (`TabDto.lazy`): its panel is drawn only once it has been shown, then kept.
 *
 * Pure: React Native and the React web renderers both run it (MateuViewController, the overlay
 * hosts, the tab strips).
 */

type Json = Record<string, unknown>;

export const BOUND_APPLY = 'bound-apply';
export const BOUND_CANCEL = 'bound-cancel';
/** The state key an island posting with its host's save carries (its path in the host's state). */
export const HOST_SAVE_MARKER = '_hostSave';
/** The component-state key the host posts its islands' states under. */
export const ISLANDS = '_islands';

/** A footer action of a bound overlay: handled by the client, never sent. */
export function isBoundOverlayAction(actionId: string | null | undefined): boolean {
  return actionId === BOUND_APPLY || actionId === BOUND_CANCEL;
}

/** The host-state path a Dialog / Drawer is bound to ('' = not bound). */
export function boundStatePathOf(overlay: unknown): string {
  const meta = (overlay as Json | null | undefined)?.['metadata'] as Json | undefined;
  const path = meta?.['boundStatePath'];
  return typeof path === 'string' ? path.trim() : '';
}

/** What Apply writes: the content's form values (not its `_` markers) under `${path}-${key}`. */
export function boundStateEntries(path: string, contentState: Json | null | undefined): Json {
  const out: Json = {};
  if (!path || !contentState) return out;
  for (const [key, value] of Object.entries(contentState)) {
    if (!key || key.startsWith('_')) continue;
    out[`${path}-${key}`] = value;
  }
  return out;
}

/**
 * The host's state with the content applied: the flattened keys, and — when the host also holds
 * the path as a nested object (a reflected form's state may) — that object updated too, so both
 * spellings say the same (the server merges dash keys over nested maps; the dash keys win anyway).
 */
export function withBoundState(hostState: Json, path: string, contentState: Json | null | undefined): Json {
  const entries = boundStateEntries(path, contentState);
  const next: Json = { ...hostState, ...entries };
  const nested = hostState[path];
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const values: Json = {};
    for (const [key, value] of Object.entries(contentState ?? {})) if (!key.startsWith('_')) values[key] = value;
    next[path] = { ...(nested as Json), ...values };
  }
  return next;
}

/** An island as the host sees it (MateuViewController implements it). */
export interface HostSaveIsland {
  /** Its `_hostSave` key ('' = it does not take part in the host's save). */
  hostSaveKey(): string;
  /** Whether it has loaded (a lazy island never opened posts nothing: the host keeps its values). */
  islandLoaded(): boolean;
  /** Its own current form state. */
  islandState(): Json;
  /** The islands drawn inside it. */
  readonly islandViews: Iterable<HostSaveIsland>;
}

/**
 * `_islands` for a host's validated action: every loaded island inside it that carries
 * `_hostSave`, keyed by it. An island that does not take part (a plain embedded view) is looked
 * through — islands inside it still post; one that does is not (what it holds is its own).
 */
export function islandsToPost(islands: Iterable<HostSaveIsland>): Record<string, Json> {
  const out: Record<string, Json> = {};
  const walk = (views: Iterable<HostSaveIsland>, depth: number) => {
    if (depth > 8) return;
    for (const island of views) {
      const key = island.hostSaveKey();
      if (!key) {
        walk(island.islandViews, depth + 1);
        continue;
      }
      if (island.islandLoaded()) out[key] = { ...island.islandState() };
    }
  };
  walk(islands, 0);
  return out;
}

/** The host's request state with `_islands` added — unchanged when no island takes part. */
export function withHostSaveIslands(state: Json, islands: Iterable<HostSaveIsland>): Json {
  const posted = islandsToPost(islands);
  return Object.keys(posted).length ? { ...state, [ISLANDS]: posted } : state;
}

/** A `@Tab(load = ON_OPEN)` tab: its panel waits until it is shown. */
export function isLazyTab(tab: unknown): boolean {
  return ((tab as Json | null | undefined)?.['metadata'] as Json | undefined)?.['lazy'] === true;
}

/**
 * Whether a tab's panel is drawn now: the selected one always; another one only once it was shown
 * and its panel must be KEPT (a lazy tab, or one holding an island — remounting an island would
 * start it again from its initialData, losing what was typed in it before the host's Save).
 * `keepAll`: a strip whose design system mounts every panel (hidden) — then only lazy ones wait.
 */
export function tabPanelDrawn(tab: unknown, index: number, selected: number, shown: ReadonlySet<number>, keepAll = false): boolean {
  if (index === selected) return true;
  if (isLazyTab(tab)) return shown.has(index);
  return keepAll || (shown.has(index) && holdsIsland(tab));
}

/** Whether a wire subtree holds a ServerSide node (an island) anywhere. */
export function holdsIsland(node: unknown, depth = 0): boolean {
  if (!node || typeof node !== 'object' || depth > 40) return false;
  if (Array.isArray(node)) return node.some((n) => holdsIsland(n, depth + 1));
  const n = node as Json;
  if (n['type'] === 'ServerSide' && depth > 0) return true;
  for (const [key, value] of Object.entries(n)) {
    if (key === 'initialData' || key === 'state' || key === 'data') continue;
    if (value && typeof value === 'object' && holdsIsland(value, depth + 1)) return true;
  }
  return false;
}

/** The view that opened an overlay, as a bound Apply needs it (MateuViewController). */
export interface BoundOverlayHost {
  applyBoundState(path: string, contentState: Json): void;
}

/**
 * A bound overlay's footer action, run by an overlay host on its TOPMOST overlay: Apply writes the
 * content's form (`content.islandState()`, the view drawn inside the overlay) into the opener's
 * state and closes; Cancel closes. False — nothing done — when the top overlay is not bound.
 */
export function runBoundOverlayAction(
  actionId: string,
  top: { component: unknown; opener?: { controller?: unknown } } | undefined,
  content: { islandState(): Json } | null | undefined,
  close: () => void,
): boolean {
  if (!top || !isBoundOverlayAction(actionId)) return false;
  const path = boundStatePathOf(top.component);
  if (!path) return false;
  if (actionId === BOUND_APPLY) {
    const host = top.opener?.controller as BoundOverlayHost | undefined;
    if (host && content) host.applyBoundState(path, content.islandState());
  }
  close();
  return true;
}
