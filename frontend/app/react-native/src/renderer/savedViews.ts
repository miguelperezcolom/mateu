/**
 * Saved views for React Native listings — the RN counterpart of the web's `savedViewsStore`: a
 * named snapshot of the smart-search conditions (free-text `searchText` + every applied filter
 * value, range bounds included), with one optionally marked default (auto-applied on first load).
 * Kept per listing scope (the route + the listing) and persisted per UI on the device
 * (`PersistedScopes`: AsyncStorage, localStorage on the web build), like the web's localStorage.
 *
 * When the app keeps them on the SERVER (`AppDto.savedViewsOnServer`, a signed-in caller), the
 * session points this store at its `_saved-views-*` actions (`setServer`): reads answer from a
 * memory cache (never the device's storage: the device may be shared), the listing is fetched once
 * and every change is sent; the server's answer replaces the cache. The server checks everything.
 */
import { PersistedScopes } from './persistedScopes.ts';
import { chromeLanguageOf, type ChromeLanguage } from '../core/chromeLanguage.ts';

export interface SavedView {
  name: string;
  /** filter values by state key (searchText + <fieldId> / <fieldId>_from / <fieldId>_to …) */
  values: Record<string, unknown>;
  isDefault?: boolean;
}

/** One call to the app's `_saved-views-<action>`, answering the listing's views (throws on a refusal). */
export type SavedViewsServer = (
  action: 'list' | 'save' | 'delete' | 'default',
  parameters: Record<string, unknown>,
) => Promise<SavedView[]>;

/** The views an answer carries (`data._savedViews`); throws with the server's message on a refusal. */
export function savedViewsOf(increment: unknown): SavedView[] {
  const answer = increment as { fragments?: { data?: Record<string, unknown> }[]; messages?: { variant?: string; title?: string; text?: string }[] } | undefined;
  for (const fragment of answer?.fragments ?? []) {
    const views = fragment?.data?.['_savedViews'];
    if (Array.isArray(views)) return views as SavedView[];
  }
  const refusal = answer?.messages?.find((m) => m.variant === 'error' || m.variant === 'warning');
  throw new Error(refusal?.text || refusal?.title || 'The saved views could not be updated');
}

export class SavedViewsStore extends PersistedScopes<SavedView[]> {
  private server: SavedViewsServer | undefined;
  private readonly cache = new Map<string, SavedView[]>();
  private readonly loading = new Map<string, Promise<SavedView[]>>();
  private readonly serverListeners = new Set<() => void>();

  constructor() {
    super('mateu-saved-views');
  }

  /** Where this UI's views live: the server's actions, or (undefined) the device. */
  setServer(server: SavedViewsServer | undefined): void {
    if (server === this.server) return;
    this.server = server;
    this.cache.clear();
    this.loading.clear();
    this.changed();
  }

  get onServer(): boolean {
    return this.server !== undefined;
  }

  override subscribe(listener: () => void): () => void {
    const off = super.subscribe(listener);
    this.serverListeners.add(listener);
    return () => {
      off();
      this.serverListeners.delete(listener);
    };
  }

  private changed(): void {
    for (const listener of [...this.serverListeners]) listener();
  }

  private answered(scope: string, views: SavedView[]): void {
    this.cache.set(scope, Array.isArray(views) ? views : []);
    this.changed();
  }

  /** Fetches a listing's views from the server (once at a time). */
  load(scope: string): Promise<SavedView[]> {
    const server = this.server;
    if (!server) return Promise.resolve(this.list(scope));
    const pending = this.loading.get(scope);
    if (pending) return pending;
    const call = server('list', { scope })
      .then((views) => { this.answered(scope, views); return this.cache.get(scope) ?? []; })
      .catch(() => { if (!this.cache.has(scope)) this.answered(scope, []); return this.cache.get(scope) ?? []; })
      .finally(() => this.loading.delete(scope));
    this.loading.set(scope, call);
    return call;
  }

  /** The device's views are ready, or the server's for this listing arrived. */
  whenLoaded(scope: string): Promise<void> {
    return this.server ? this.load(scope).then(() => undefined) : this.whenReady();
  }

  private send(scope: string, action: 'save' | 'delete' | 'default', parameters: Record<string, unknown>, optimistic: SavedView[]): void {
    const server = this.server!;
    this.cache.set(scope, optimistic);
    this.changed();
    server(action, { scope, ...parameters })
      .then((views) => this.answered(scope, views))
      // refused or failed: the server's own list is the truth again (the error was already shown)
      .catch(() => { this.cache.delete(scope); void this.load(scope); });
  }

  list(scope: string): SavedView[] {
    if (this.server) {
      if (!this.cache.has(scope)) void this.load(scope);
      return this.cache.get(scope) ?? [];
    }
    return this.read(scope) ?? [];
  }

  /** Save (or replace, matching by name) a view. Empty names / empty snapshots are ignored. */
  save(scope: string, view: SavedView): void {
    const name = view.name?.trim();
    if (!name || Object.keys(view.values ?? {}).length === 0) return;
    const views = this.list(scope).filter((v) => v.name !== name);
    views.push({ ...view, name });
    if (this.server) {
      this.send(scope, 'save', { name, values: view.values, isDefault: view.isDefault === true }, views);
      return;
    }
    this.write(scope, views);
  }

  delete(scope: string, name: string): void {
    const views = this.list(scope).filter((v) => v.name !== name);
    if (this.server) {
      this.send(scope, 'delete', { name }, views);
      return;
    }
    this.write(scope, views.length === 0 ? undefined : views);
  }

  /** Toggle the default flag on `name` (clearing it from every other view in the scope). */
  setDefault(scope: string, name: string): void {
    const views = this.list(scope).map((v) => ({
      ...v,
      isDefault: v.name === name ? !v.isDefault : false,
    }));
    if (this.server) {
      this.send(scope, 'default', { name: views.find((v) => v.isDefault)?.name ?? null }, views);
      return;
    }
    this.write(scope, views);
  }

  defaultView(scope: string): SavedView | undefined {
    return this.list(scope).find((v) => v.isDefault);
  }
}

/** The process-wide views: the single-backend app's (each hub session owns its own). */
export const sharedSavedViews = new SavedViewsStore();

export const listSavedViews = (scope: string): SavedView[] => sharedSavedViews.list(scope);

/** Save (or replace, matching by name) a view. Empty names / empty snapshots are ignored. */
export const saveView = (scope: string, view: SavedView): void => sharedSavedViews.save(scope, view);

export const deleteView = (scope: string, name: string): void => sharedSavedViews.delete(scope, name);

/** Toggle the default flag on `name` (clearing it from every other view in the scope). */
export const setDefaultView = (scope: string, name: string): void => sharedSavedViews.setDefault(scope, name);

export const defaultView = (scope: string): SavedView | undefined => sharedSavedViews.defaultView(scope);

/**
 * A view's conditions as they apply to the listing NOW: keys it no longer has (a filter renamed or
 * removed since the view was saved) are dropped and named, so the user is told.
 */
export function reconcileView(view: SavedView, knownKeys: Iterable<string>): { values: Record<string, unknown>; dropped: string[] } {
  const known = new Set(knownKeys);
  const values: Record<string, unknown> = {};
  const dropped: string[] = [];
  for (const [key, value] of Object.entries(view.values ?? {})) {
    if (known.has(key)) values[key] = value;
    else dropped.push(key.replace(/_(from|to)$/, ''));
  }
  return { values, dropped: [...new Set(dropped)] };
}

const STALE: Record<ChromeLanguage, string> = {
  en: 'Some conditions of “{name}” no longer apply: {fields}',
  es: 'Algunas condiciones de «{name}» ya no se aplican: {fields}',
  fr: 'Certaines conditions de « {name} » ne s’appliquent plus : {fields}',
  de: 'Einige Bedingungen von „{name}“ gelten nicht mehr: {fields}',
  pt: 'Algumas condições de “{name}” já não se aplicam: {fields}',
  it: 'Alcune condizioni di «{name}» non si applicano più: {fields}',
};

/** The notice for a view whose filters the listing no longer has (the web's `savedViewStale`). */
export function staleViewText(locale: string | null | undefined, name: string, dropped: string[]): string {
  return STALE[chromeLanguageOf(locale)].replace('{name}', name).replace('{fields}', dropped.join(', '));
}

/** What `savedViewsServerFor` needs of a session (MateuSession has it). */
interface SavedViewsSession {
  api: { runAction(params: never): Promise<unknown> };
  appState: Record<string, unknown>;
  notify: (title: string | null, text: string, variant: 'error') => void;
}

/** The call to the app's `_saved-views-*` actions, for an app that keeps the views on the server. */
export function savedViewsServerFor(
  session: SavedViewsSession,
  meta: { savedViewsOnServer?: boolean; serverSideType?: string; rootRoute?: string } | null | undefined,
): SavedViewsServer | undefined {
  if (meta?.savedViewsOnServer !== true) return undefined;
  const root = String(meta.rootRoute ?? '').replace(/^\/+/, '');
  return async (action, parameters) => {
    const increment = await session.api.runAction({
      route: root ? '/' + root : '',
      consumedRoute: '',
      actionId: '_saved-views-' + action,
      serverSideType: meta.serverSideType ?? null,
      initiatorComponentId: 'saved-views',
      componentState: {},
      appState: session.appState,
      parameters,
      background: true,
    } as never);
    try {
      return savedViewsOf(increment);
    } catch (e) {
      if (action !== 'list') session.notify(null, (e as Error).message, 'error');
      throw e;
    }
  };
}
