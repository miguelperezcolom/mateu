// The `_saved-views-list|save|rename|delete|default` actions and the in-memory default store (Java's
// SavedViewsActionRunner, SavedViews and InMemorySavedViewStore). The owner is ALWAYS the signed-in caller.
import type { Json } from "../dtos/build.js";
import { MateuForbiddenException, UserFacingException } from "../uidl/messages.js";
import type { SavedListingView, SavedViewStore } from "../uidl/savedViews.js";
import { currentRequest, type RunActionRq } from "./request.js";
import { increment, type Increment, type SyncHandler } from "./sync.js";

export const SAVED_VIEWS_PREFIX = "_saved-views-";
const MAX_VIEWS_PER_LISTING = 50;
const MAX_NAME_LENGTH = 100;
const MAX_SCOPE_LENGTH = 512;
const MAX_VALUES = 100;
const MAX_KEY_LENGTH = 200;
const MAX_TEXT_LENGTH = 2000;
const MAX_LIST_SIZE = 200;

export class InMemorySavedViewStore implements SavedViewStore {
  static readonly MAX_OWNERS = 10_000;
  static readonly MAX_VIEWS_PER_OWNER = 500;
  private readonly views = new Map<string, Map<string, SavedListingView[]>>();

  list(owner: string, scope: string): SavedListingView[] {
    return [...(this.views.get(owner)?.get(scope) ?? [])];
  }

  save(owner: string, scope: string, view: SavedListingView): void {
    let byScope = this.views.get(owner);
    if (!byScope) {
      if (this.views.size >= InMemorySavedViewStore.MAX_OWNERS) throw new UserFacingException("Saved views are full on this server. Try again later.");
      this.views.set(owner, (byScope = new Map()));
    }
    let list = byScope.get(scope) ?? [];
    const at = list.findIndex((v) => v.name === view.name);
    if (at < 0 && [...byScope.values()].reduce((n, l) => n + l.length, 0) >= InMemorySavedViewStore.MAX_VIEWS_PER_OWNER) {
      throw new UserFacingException("You have too many saved views. Delete some first.");
    }
    // one preferred view per list
    if (view.preferred) list = list.map((v) => ({ ...v, preferred: false }));
    if (at < 0) list.push(view);
    else list[at] = view;
    byScope.set(scope, list);
  }

  delete(owner: string, scope: string, name: string): void {
    const byScope = this.views.get(owner);
    const list = byScope?.get(scope);
    if (!byScope || !list) return;
    const left = list.filter((v) => v.name !== name);
    if (left.length) byScope.set(scope, left);
    else byScope.delete(scope);
    if (!byScope.size) this.views.delete(owner);
  }

  setPreferred(owner: string, scope: string, name: string | undefined): void {
    const byScope = this.views.get(owner);
    const list = byScope?.get(scope);
    if (byScope && list) byScope.set(scope, list.map((v) => ({ ...v, preferred: v.name === name })));
  }
}

const DEFAULT_STORE = new InMemorySavedViewStore();
let warned = false;

export interface SavedViewsSettings {
  /** Whether views are kept on the server at all (not `savedViews: "browser"`). */
  server: boolean;
  store?: SavedViewStore;
}

export const savedViewsOwner = (): string | undefined => {
  const name = currentRequest().identity?.name;
  return name && name.trim() ? name : undefined;
};

const cannotSave = () => new UserFacingException("That view cannot be saved.");

function scopeOf(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim() || raw.length > MAX_SCOPE_LENGTH) throw new UserFacingException("Which listing?");
  return raw;
}

function nameOf(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) throw new UserFacingException("Give the view a name.");
  if (name.length > MAX_NAME_LENGTH || /\p{Cc}/u.test(name)) throw new UserFacingException("That name is too long.");
  return name;
}

/** A string, a number, a boolean or a list of those: nothing nested, nothing huge. */
function scalarOrList(value: unknown, nested = false): unknown {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") {
    if (value.length > MAX_TEXT_LENGTH) throw cannotSave();
    return value || undefined;
  }
  if (Array.isArray(value) && !nested && value.length <= MAX_LIST_SIZE) {
    const items = value.map((v) => scalarOrList(v, true)).filter((v) => v !== undefined);
    return items.length ? items : undefined;
  }
  throw cannotSave();
}

function valuesOf(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length > MAX_VALUES) throw cannotSave();
  const values: [string, unknown][] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!key.trim() || key.length > MAX_KEY_LENGTH) throw cannotSave();
    const kept = scalarOrList(value);
    if (kept !== undefined) values.push([key, kept]);
  }
  if (!values.length) throw new UserFacingException("Apply some filters first.");
  return Object.fromEntries(values);
}

export async function savedViewsAction(handler: SyncHandler, rq: RunActionRq): Promise<Increment> {
  const action = rq.actionId!;
  const owner = savedViewsOwner();
  const settings = handler.savedViews;
  if (!owner || !settings.server) {
    handler.logger.warn(`Refused ${action}: views are not kept on the server for this caller`);
    throw new MateuForbiddenException(`${action}: not available`);
  }
  let store = settings.store;
  if (!store) {
    store = DEFAULT_STORE;
    if (!warned) {
      warned = true;
      handler.logger.warn('Saved listing views are kept in memory and are lost on restart: pass a savedViewStore to keep them, or savedViews: "browser"');
    }
  }
  const parameters = rq.parameters ?? {};
  const scope = scopeOf(parameters["scope"]);
  switch (action.slice(SAVED_VIEWS_PREFIX.length)) {
    case "list":
      break;
    case "save": {
      const name = nameOf(parameters["name"]);
      const values = valuesOf(parameters["values"]);
      const existing = await store.list(owner, scope);
      if (!existing.some((v) => v.name === name) && existing.length >= MAX_VIEWS_PER_LISTING) {
        throw new UserFacingException("This listing has too many saved views. Delete some first.");
      }
      await store.save(owner, scope, { name, values, preferred: parameters["isDefault"] === true });
      break;
    }
    case "delete":
      await store.delete(owner, scope, nameOf(parameters["name"]));
      break;
    case "rename": {
      const name = nameOf(parameters["name"]);
      const newName = nameOf(parameters["newName"]);
      const existing = await store.list(owner, scope);
      const view = existing.find((v) => v.name === name);
      if (!view) throw new UserFacingException("That view no longer exists.");
      if (name !== newName) {
        if (existing.some((v) => v.name === newName)) throw new UserFacingException("A view with that name already exists.");
        await store.save(owner, scope, { name: newName, values: view.values, preferred: view.preferred });
        await store.delete(owner, scope, name);
        if (view.preferred) await store.setPreferred(owner, scope, newName);
      }
      break;
    }
    case "default": {
      const raw = parameters["name"];
      const name = raw === undefined || raw === null || raw === "" ? undefined : nameOf(raw);
      if (name !== undefined && !(await store.list(owner, scope)).some((v) => v.name === name)) throw new UserFacingException("That view no longer exists.");
      await store.setPreferred(owner, scope, name);
      break;
    }
    default:
      throw new MateuForbiddenException(`no such action '${action.slice(0, 120)}'`);
  }
  const data: Json = { _savedViews: (await store.list(owner, scope)).map((v) => ({ name: v.name, values: v.values, isDefault: v.preferred })) };
  return increment({ fragments: [{ targetComponentId: handler.target(rq), data, action: "Replace" }] });
}
