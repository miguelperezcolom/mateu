// Hierarchical actions: the enablement a button declares, compiled for the wire and re-checked
// before its action runs (design/backoffice-components.md §B, implementation contract D-B2).
//
// A button may declare `enabledWhen` (a client expression), a `disabledReason` and — on the
// declarative decorators — `selection` (any | none | one | many), which the SERVER compiles into
// `enabledWhen` here, never sent as such. Before an action method runs the server finds the button
// that dispatches it — the decorator on the method, a fluent button of the view's component tree,
// an app header action — and, when it declares `enabledWhen`, evaluates it over `state` (the
// component state), `appState`, `selection` and `selectionCount`; falsy → UserFacingException with
// the interpolated reason, else NOT_AVAILABLE, and the method never runs. An expression naming a
// client-only root (`data`, `appData`) or that cannot be parsed is not checked (the client decides
// it alone). The TypeScript twin of Java's ActionEnablement, .NET's and Python's action_enablement.
import { checked, recordOf, seen } from "./pageScope.js";
import type { Json } from "../dtos/build.js";
import { CollectionDetail } from "../uidl/archetypes.js";
import { Component } from "../uidl/components.js";
import { UserFacingException } from "../uidl/messages.js";
import { evaluate, parse } from "./expression.js";
import type { RunActionRq } from "./request.js";

/** The refusal when the button declares no reason (identical in every backend). */
export const NOT_AVAILABLE = "This action is not available.";
/** The refusal when the page says the button is enabled and the stored record no longer does. */
const NO_LONGER = "This is no longer possible. Reload the page and try again.";

export type Selection = "any" | "none" | "one" | "many";

/** The hierarchical-action members a declarative button (@toolbar, @button, @listToolbarButton) may carry. */
export interface ActionLook {
  section?: string;
  enabledWhen?: string;
  visibleWhen?: string;
  disabledReason?: string;
  confirm?: string;
  selection?: Selection;
}

const SELECTION_RULES: Record<string, [string, string]> = {
  none: ["selectionCount == 0", "Clear the selection first"],
  one: ["selectionCount == 1", "Select one row"],
  many: ["selectionCount >= 1", "Select at least one row"],
};

/** On a collection-detail page the selection is the OPEN ITEM: it has no checked rows, so
 *  `selectionCount` would always be 0. */
const OPEN_ITEM_RULES: Record<string, [string, string]> = {
  none: ["!state._selectedId", "Clear the selection first"],
  one: ["!!state._selectedId", "Select an item"],
  many: ["!!state._selectedId", "Select an item"],
};

/** Whether the view class is a list with the picked item beside it (CollectionDetail). */
export function picksAnItem(cls: Function | undefined): boolean {
  return !!cls && cls.prototype instanceof CollectionDetail;
}

function blank(s: unknown): string | undefined {
  return typeof s === "string" && s.trim() ? s : undefined;
}

/** `selection` compiled into `enabledWhen`: ANDed before a declared one, the default reason only
 *  when neither a reason nor an expression is declared; `many` also requires selected rows. */
export function compileSelection(selection: Selection | undefined, enabledWhen: string | undefined, disabledReason: string | undefined, openItem = false): { enabledWhen?: string; disabledReason?: string; rowsSelectedRequired: boolean } {
  enabledWhen = blank(enabledWhen);
  disabledReason = blank(disabledReason);
  const rule = selection ? (openItem ? OPEN_ITEM_RULES : SELECTION_RULES)[String(selection).toLowerCase()] : undefined;
  if (!rule) return { enabledWhen, disabledReason, rowsSelectedRequired: false };
  const [condition, reason] = rule;
  return {
    enabledWhen: enabledWhen ? `(${condition}) && (${enabledWhen})` : condition,
    disabledReason: disabledReason ?? (enabledWhen ? undefined : reason),
    rowsSelectedRequired: !openItem && String(selection).toLowerCase() === "many",
  };
}

/** The ButtonDto members a declarative button's look adds (selection compiled). */
export function lookMembers(look: ActionLook | undefined, owner?: Function): Json {
  if (!look) return {};
  const compiled = compileSelection(look.selection, look.enabledWhen, look.disabledReason, picksAnItem(owner));
  return {
    section: blank(look.section),
    enabledWhen: compiled.enabledWhen,
    visibleWhen: blank(look.visibleWhen),
    disabledReason: compiled.disabledReason,
    confirm: blank(look.confirm),
    rowsSelectedRequired: compiled.rowsSelectedRequired || undefined,
  };
}

/** The look a method declares: from the first of @toolbar, @listToolbarButton, @button declaring each member. */
export function lookOf(markers: Record<string, unknown> | undefined): ActionLook | undefined {
  if (!markers) return undefined;
  const looks = ["toolbar", "listToolbarButton", "button"].map((k) => markers[k]).filter((v): v is ActionLook => !!v && typeof v === "object");
  if (!looks.length) return undefined;
  const first = (key: keyof ActionLook) => looks.map((l) => blank(l[key])).find((v) => v !== undefined);
  const selection = looks.map((l) => l.selection).find((s) => s && s !== "any");
  const look: ActionLook = {
    section: first("section"),
    enabledWhen: first("enabledWhen"),
    visibleWhen: first("visibleWhen"),
    disabledReason: first("disabledReason"),
    confirm: first("confirm"),
    selection,
  };
  return Object.values(look).some((v) => v !== undefined) ? look : undefined;
}

// ── the server re-check (D-B2) ────────────────────────────────────────────────────────────

const CLIENT_ONLY = /(?<![.\w$])(data|appData)(?![\w$])/;

interface Scope {
  vars: Record<string, unknown>;
}

function scopeOf(rq: RunActionRq, listingId?: string, asSent = false): Scope {
  // as the page has checked it: a read-only status is not the request's to say
  const state = asSent ? { ...(rq.componentState ?? {}) } : checked({ ...(rq.componentState ?? {}) });
  const selection = selectionOf(state, listingId);
  return { vars: { state, appState: rq.appState ?? {}, selection, selectionCount: selection.length } };
}

/** The selected rows: the button's own listing / grid (`<listingId>_selected_items`) when it is a
 *  list, else `state.crud_selected_items` when it is a list, else the first (by sorted key)
 *  `*_selected_items` holding a list, else an empty list. */
export function selectionOf(state: Record<string, unknown>, listingId?: string): unknown[] {
  if (listingId && Array.isArray(state[`${listingId}_selected_items`])) return state[`${listingId}_selected_items`] as unknown[];
  if (Array.isArray(state["crud_selected_items"])) return state["crud_selected_items"] as unknown[];
  for (const key of Object.keys(state)
    .filter((k) => k.endsWith("_selected_items"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (Array.isArray(state[key])) return state[key] as unknown[];
  }
  return [];
}

/** Refuses `actionId` when the button dispatching it declares an `enabledWhen` that is false for
 *  this request. `listingId`: the listing / grid the button acts on (a bulk bar's grid), whose
 *  selection `selection` / `selectionCount` read first. `posted`: the request as the browser sent it, when
 *  `rq` carries the stored rows in the place of the selected ones. */
export function ensureEnabled(instance: object, markers: Record<string, unknown> | undefined, actionId: string, rq: RunActionRq, listingId?: string, posted?: RunActionRq): void {
  const found = findEnablement(instance, markers, actionId);
  if (!found?.enabledWhen) return;
  const expression = found.enabledWhen;
  if (CLIENT_ONLY.test(expression)) return;
  try {
    parse(expression);
  } catch {
    return; // outside the subset: only the client decides
  }
  const scope = scopeOf(rq, listingId);
  const holds = (over: Scope): boolean => {
    try {
      return !!evaluate(expression, over.vars);
    } catch (e) {
      // nobody can say it is enabled: a member of a missing value…
      console.warn(`[mateu] refused: '${actionId}' of ${rq.serverSideType} is enabled when "${expression}", which cannot be evaluated over what the page holds (${String(e)}). Write it so that it can be when a value is missing (state.name?.length > 0)`);
      return false;
    }
  };
  const record = recordOf();
  const gone = !!record && !record.stored;
  if (!gone && holds(scope)) return;
  // the page is behind the store: it says itself that the button is enabled
  if (gone || ((record || posted) && holds(scopeOf(posted ?? rq, listingId, true)))) throw new UserFacingException(NO_LONGER);
  const text = found.disabledReason ? blank(interpolate(found.disabledReason, { vars: { ...scope.vars, state: seen(scope.vars["state"] as Record<string, unknown>) } })) : undefined;
  throw new UserFacingException(text ?? NOT_AVAILABLE);
}

interface Enablement {
  enabledWhen?: string;
  disabledReason?: string;
}

/** The method's own look first, then a fluent button of the view's tree, then an app header action. */
function findEnablement(instance: object, markers: Record<string, unknown> | undefined, actionId: string): Enablement | undefined {
  const look = lookOf(markers);
  if (look) {
    const compiled = compileSelection(look.selection, look.enabledWhen, look.disabledReason, instance instanceof CollectionDetail);
    if (compiled.enabledWhen) return compiled;
  }
  const supplier = instance as { component?: () => unknown };
  if (typeof supplier.component === "function") {
    let tree: unknown;
    try {
      tree = supplier.component();
    } catch (e) {
      throw undrawn(instance, actionId, e);
    }
    const b = findButton(tree, actionId, new Set(), 0);
    if (b) return { enabledWhen: blank(b["enabledWhen"]), disabledReason: blank(b["disabledReason"]) };
  }
  const app = instance as { appActions?: () => unknown[] };
  if (typeof app.appActions === "function") {
    let actions: unknown[] | undefined;
    try {
      actions = app.appActions();
    } catch (e) {
      throw undrawn(instance, actionId, e);
    }
    const h = findHeaderAction(actions, actionId);
    if (h) return { enabledWhen: blank(h["enabledWhen"]), disabledReason: blank(h["disabledReason"]) };
  }
  return undefined;
}

/** Nobody can say whether the button is enabled: it is not. */
function undrawn(instance: object, actionId: string, failure: unknown): UserFacingException {
  console.warn(`[mateu] ${instance.constructor.name} could not be drawn, so '${actionId}' is refused:`, failure);
  return new UserFacingException(NOT_AVAILABLE);
}

function findHeaderAction(actions: unknown[] | undefined, actionId: string): Record<string, unknown> | undefined {
  for (const a of actions ?? []) {
    const r = a as Record<string, unknown>;
    if (r["actionId"] === actionId && blank(r["enabledWhen"])) return r;
    const child = findHeaderAction(r["children"] as unknown[] | undefined, actionId);
    if (child) return child;
  }
  return undefined;
}

/** The first fluent Button of the tree dispatching `actionId` that declares an `enabledWhen`. */
function findButton(node: unknown, actionId: string, seen: Set<unknown>, depth: number): Record<string, unknown> | undefined {
  if (node === null || typeof node !== "object" || depth > 64 || seen.has(node)) return undefined;
  seen.add(node);
  if (Array.isArray(node)) {
    for (const x of node) {
      const found = findButton(x, actionId, seen, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  const r = node as Record<string, unknown>;
  if (node instanceof Component && node.wireType === "Button" && r["actionId"] === actionId && blank(r["enabledWhen"])) return r;
  if (!(node instanceof Component) && Object.getPrototypeOf(node) !== Object.prototype) return undefined;
  for (const v of Object.values(r)) {
    const found = findButton(v, actionId, seen, depth + 1);
    if (found) return found;
  }
  return undefined;
}

/** A `${…}` text against the scope: what cannot be evaluated renders empty. */
function interpolate(text: string, scope: Scope): string {
  return text.replace(/\$\{([^}]*)\}/g, (_m, expr: string) => {
    try {
      const v = evaluate(expr.trim(), scope.vars, { cache: false });
      return v === null || v === undefined ? "" : String(v);
    } catch {
      return "";
    }
  });
}
