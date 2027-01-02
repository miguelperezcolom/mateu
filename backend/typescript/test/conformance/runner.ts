// The TypeScript half of the shared wire conformance corpus (conformance/cases). The expectation
// lives OUTSIDE this port, generated from the Java reference: TypeScript does not assert what it
// does, it asserts that it meets the spec. Same rules as the Java, .NET and Python runners.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { errorIncrement, newCorrelationId } from "../../src/core/errors.js";
import { MateuRegistry, typeName } from "../../src/core/registry.js";
import { withRequest } from "../../src/core/request.js";
import { createSyncHandler } from "../../src/core/handler.js";
import { normalise, SEAL_PLACEHOLDER } from "./normalise.js";
import * as scopeSeals from "../../src/core/scopeSeals.js";

export const CORPUS = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../conformance/cases");

type Json = Record<string, unknown>;

export const MEDIATED = new Set([
  "record-page-banner-buttons", "split-listing",
  "wizard-labels", "wizard-rules", "wizard-rules-next", "wizard-rules-veto", "wizard-step-button", "wizard-toolbar-run", "crud-generated-new", "crud-generated-edit", "crud-hidden-in", "crud-hidden-in-edit", "crud-hidden-in-new",
  "crud-hidden-constraints-edit", "crud-hidden-constraints-new", "crud", "crud-grouped", "listing-navigable", "listing-navigable-header", "listing-own-actions", "wizard-completed", "wizard", "wizard-step-2", "wizard-accordion", "wizard-accumulative",
  "crud-new", "crud-edit", "crud-view", "editable-view", "editable-view-edit", "view-toolbar-button", "bulk-actions", "crud-nested-form",
  "routed-tabs-crud-new", "routed-tabs-crud-listing", "subresource-listing", "record-edit-in-place", "foldout-detail",
]);
export const MEDIATED_FORMS = new Set([
  "record-page-banner-buttons", "split-listing",
  "crud-generated-new", "crud-generated-edit", "crud-hidden-in-edit", "crud-hidden-in-new", "crud-hidden-constraints-edit",
  "crud-hidden-constraints-new", "crud-new", "crud-edit", "crud-view", "editable-view", "editable-view-edit", "view-toolbar-button",
  "crud-nested-form", "routed-tabs-crud-new", "routed-tabs-crud-listing", "subresource-listing", "record-edit-in-place", "foldout-detail",
]);
export const FORM_STATE_PINNED = new Set(["routed-tabs-crud-new", "crud-generated-new", "crud-generated-edit"]);
export const ACTIONS_UNPINNED = new Set(["collection-detail", "collection-detail-tree", "collection-detail-tree-view"]);
export const PROXY_ANSWERS = new Set(["definition-proxied-bulk", "app-source-proxied", "app-source-no-such-role"]);

/** Stands for "no fixture type": the case is a specs/ui directory of its own. */
export class YamlCase {}

export function corpusCases(): string[] {
  return readdirSync(CORPUS).filter((d) => statSync(join(CORPUS, d)).isDirectory()).sort();
}

function withoutPageActions(inc: Json, kase: string): Json {
  if (ACTIONS_UNPINNED.has(kase)) for (const f of (inc["fragments"] as Json[]) ?? []) if (f["component"]) delete (f["component"] as Json)["actions"];
  return inc;
}

function withoutMediatedRoute(inc: Json): Json {
  for (const f of (inc["fragments"] as Json[]) ?? []) if (f["component"]) delete (f["component"] as Json)["route"];
  return inc;
}

function withoutPrivateKeys(state: unknown): void {
  if (state && typeof state === "object") for (const k of Object.keys(state)) if (k.startsWith("_")) delete (state as Json)[k];
}

function withoutMediatorProtocol(inc: Json, keepFormState = false): Json {
  for (const f of (inc["fragments"] as Json[]) ?? []) {
    if (keepFormState) {
      withoutPrivateKeys(f["state"]);
      if (f["component"]) withoutPrivateKeys((f["component"] as Json)["initialData"]);
    } else delete f["state"];
    const c = f["component"] as Json | undefined;
    if (c) {
      const nested = ((c["actions"] as Json[]) ?? []).filter((a) => String(a["id"] ?? "").startsWith("nested-form-action-"));
      delete c["actions"];
      if (nested.length) c["actions"] = nested;
      if (!keepFormState) delete c["initialData"];
      if (Array.isArray(c["triggers"])) c["triggers"] = (c["triggers"] as Json[]).filter((t) => !String(t["eventName"] ?? "").startsWith("mateu-crud:"));
    }
  }
  return inc;
}

export function expected(kase: string, root = CORPUS): unknown {
  return normalise(JSON.parse(readFileSync(join(root, kase, "expected.json"), "utf8")));
}

export interface Fixtures {
  classes: Function[];
  cases: Record<string, Function>;
}

export async function actual(fixtures: Fixtures, kase: string, root = CORPUS): Promise<unknown> {
  const view = fixtures.cases[kase];
  if (!view) throw new Error(`no fixture for ${kase}`);
  const specs = join(root, kase, "specs", "ui");
  const requestFile = join(root, kase, "request.json");
  const req: Json = existsSync(requestFile) ? JSON.parse(readFileSync(requestFile, "utf8")) : {};
  if (view === YamlCase) {
    // a YAML case is served from its own specs alone, as Java boots a Mateu for it: none of the
    // fixture routes may answer for it (an app at the root would)
    const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: specs, environment: (req["environment"] as string) ?? null });
    const inc = await withRequest({}, () =>
      handler.handle({
        route: (req["route"] as string) ?? "",
        consumedRoute: (req["consumedRoute"] as string) ?? null,
        actionId: (req["actionId"] as string) ?? "",
        componentState: (req["componentState"] as Json) ?? {},
        parameters: (req["parameters"] as Json) ?? {},
      }),
    );
    return normalise(JSON.parse(JSON.stringify(inc)));
  }
  const handler = createSyncHandler(new MateuRegistry(fixtures.classes), {});
  if (existsSync(requestFile)) {
    // a request naming <seal> gets a real one: what the island's page would have sealed — the
    // _subresource/<Host>/<field> it names, with the state's values of the names its _scope lists
    const route = (req["route"] as string) ?? "";
    if (route.includes(SEAL_PLACEHOLDER)) {
      const [path, query] = route.split("?", 2) as [string, string];
      const parts = path.replace(/^\/+/, "").split("/");
      const state = (req["componentState"] as Json) ?? {};
      const names = (new URLSearchParams(query.replace(SEAL_PLACEHOLDER, "")).get("_scope") ?? "").split(",").filter(Boolean);
      const seal = await withRequest({}, async () => scopeSeals.issue(handler.mapper.uploads, view, `${parts[1]}.${parts[2]}`, Object.fromEntries(names.map((n) => [n, state[n]])), true, {}));
      req["route"] = route.replace(SEAL_PLACEHOLDER, encodeURIComponent(seal!));
    }
    let inc: Json;
    try {
      inc = await withRequest({}, () =>
        handler.handle({
          route: (req["route"] as string) ?? "",
          consumedRoute: (req["consumedRoute"] as string) ?? null,
          actionId: (req["actionId"] as string) ?? "",
          componentState: (req["componentState"] as Json) ?? {},
          parameters: (req["parameters"] as Json) ?? {},
          origin: (req["origin"] as Json) ?? null,
          serverSideType: "serverSideType" in req ? (req["serverSideType"] as string | null) : typeName(view),
        }),
      );
    } catch (error) {
      inc = errorIncrement(error, newCorrelationId(), false, req["actionId"] as string, { error: () => {}, warn: () => {} });
    }
    let out = withoutPageActions(normalise(JSON.parse(JSON.stringify(inc))) as Json, kase);
    if (MEDIATED_FORMS.has(kase)) out = withoutMediatedRoute(out);
    return normalise(MEDIATED.has(kase) ? withoutMediatorProtocol(out, FORM_STATE_PINNED.has(kase)) : out);
  }
  const inc = await withRequest({}, () => handler.handle({ serverSideType: typeName(view) }));
  const out = withoutPageActions(normalise(JSON.parse(JSON.stringify(inc))) as Json, kase);
  return normalise(MEDIATED.has(kase) ? withoutMediatorProtocol(out) : out);
}
