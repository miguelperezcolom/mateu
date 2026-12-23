// UIs authored as DATA: `specs/ui/routes.yaml` (the authored route table), YAML page definitions,
// partials and the business-component catalogue — the ports' route_registry / yaml_spec_loader /
// yaml_preview. A YAML node already speaks the wire's member names, so it maps to the wire almost
// one to one; the few renames (a FormField's `id` → `fieldId`) and defaults live here.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative, resolve, sep } from "node:path";
import { parse } from "yaml";
import { client, meta, stripUndefined, type ComponentDto, type Json } from "../dtos/build.js";
import type { AccessGate } from "../uidl/decorators.js";
import type { Mapper } from "./mapper/mapper.js";
import { ListingComponent } from "../uidl/components.js";
import { expandFormHeader } from "./pageHeader.js";
import { chainParams } from "./routedTabs.js";
import { contentOf as templateContentOf, ownsHeader as templateOwnsHeader, templateMetadataOf } from "./pageTemplates.js";
import type { RestDataSource } from "./restSources.js";
import { camelcasize, humanizeConstant } from "./naming.js";
import { requiredCondition } from "./validation.js";
import { trimSlashes } from "./paths.js";
import { busyLabelOf } from "./request.js";
import { buttonGroupDto, finishLayout, gridColumnMetadata, formFieldExtras, isComponentNode, layoutStyle, mapSpecialYaml, stepCommand } from "./yamlComponents.js";

import type { RouteEntry } from "../uidl/routes.js";
export type { RouteEntry };

export interface RouteMatch {
  entry: RouteEntry;
  pathParams: Json;
}

function norm(route: string | null | undefined): string {
  return trimSlashes((route ?? "").split("?")[0]!);
}

/**
 * Whether `route` (its path, before any query) has a `.` or `..` segment — also percent-encoded —
 * or a backslash: a spelling the authored table never matches, which the file system resolves to
 * another file than the route says (`/hello/../admin` served admin.yaml with none of its route's
 * `access:`). No real route has one. Mirrors Java's YamlUidlLoader.hasUnsafeSegments.
 */
export function hasUnsafeSegments(route: string | null | undefined): boolean {
  if (!route) return false;
  const path = route.split("?", 1)[0]!;
  const decoded = path.replace(/%2e/gi, ".").replace(/%2f/gi, "/").replace(/%5c/gi, "\\");
  if (decoded.includes("\\") || decoded.includes("\0")) return true;
  return decoded.split("/").some((segment) => segment === "." || segment === "..");
}

/** The `type:` of the files under specs/ui that are catalogues, never a page a route renders. */
const CATALOGUE_KINDS = new Set(["UI", "Routes", "Sources", "Types", "Components", "Partial", "Actions", "Translations", "Environment", "Project"]);

/** Whether a definition's root is a component tree: it names a component `type:` (Java reads it
 *  as a Component, and a file that is none — routes.yaml, sources.yaml — is no page). */
function isPageLayout(node: unknown): node is Json {
  if (!node || typeof node !== "object" || Array.isArray(node)) return false;
  const type = (node as Json)["type"];
  return typeof type === "string" && type.trim() !== "" && !CATALOGUE_KINDS.has(type);
}

function readYaml(file: string): unknown {
  try {
    return parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

function yamlFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...yamlFiles(full));
    else if ([".yaml", ".yml"].includes(extname(name))) out.push(full);
  }
  return out;
}

/** The authored `kind:` of a route node — collection or record; any other value warns and counts
 * as not declared (the kind is inferred) (Java's RouteRegistry.kindOf). */
function kindOf(raw: Json, route: string): RouteEntry["kind"] {
  if (raw["kind"] === undefined || raw["kind"] === null) return undefined;
  const value = String(raw["kind"]).trim().toLowerCase();
  if (value === "collection" || value === "record") return value;
  console.warn("[mateu]", `Route '${route}' declares kind '${value}': expected 'collection' or 'record'; inferring it`);
  return undefined;
}

/** The authored route table (routes.yaml and any `type: Routes` file). */
export class RouteRegistry {
  readonly entries: RouteEntry[] = [];

  /** `supplied`: the routes authored in CODE (RouteEntrySupplier), which routes.yaml overrides. */
  /** The `type: UI` mounts the specs directory declares: base path and `home:`. */
  readonly mounts: { basePath: string; home?: string; file: string }[] = [];

  constructor(
    readonly directory: string | null,
    supplied: RouteEntry[] = [],
  ) {
    if (directory) {
      this.load(directory);
      this.applyHomes();
    }
    const authored = new Set(this.entries.map((e) => e.route));
    const flatten = (raw: RouteEntry, parent?: string) => {
      const route = [parent ?? "", norm(raw.route)].filter(Boolean).join("/");
      const { children, ...rest } = raw;
      const entry = stripUndefined({ ...rest, route, parent: parent ?? (raw.parent ? norm(raw.parent) : undefined) }) as RouteEntry;
      if (!authored.has(route)) this.entries.push(entry);
      for (const child of children ?? []) flatten(child, route);
    };
    for (const raw of supplied) flatten(raw);
  }

  /**
   * Each mount's `home:` — a route of the mount that is its home page. A mount that authors no root
   * route gets its root as a copy of the home entry; an authored root wins; a home naming no route
   * (or carrying `:params`) is warned about and ignored (Java's RouteRegistry.applyHomes).
   */
  private applyHomes(): void {
    const applied = new Set<string>();
    for (const m of this.mounts) {
      if (!m.home || applied.has(m.basePath)) continue;
      const absolute = [m.basePath, m.home].filter(Boolean).join("/");
      const entry = this.entries.find((e) => e.route === absolute);
      if (!entry || m.home.includes(":")) {
        console.warn("[mateu]", `Mount ${m.file} declares home '${m.home}', which ${entry ? "has path parameters the mount root cannot fill" : "is not a route of the mount"}; ignoring it`);
        continue;
      }
      applied.add(m.basePath);
      if (this.entries.some((e) => e.route === m.basePath)) continue;
      const { parent: _p, ...rest } = entry;
      void _p;
      this.entries.push({ ...rest, route: m.basePath });
    }
  }

  /** The mount `route` belongs to (the longest base path it sits under); the root when none claims it. */
  mountOf(route: string | null | undefined): { basePath: string; home?: string } {
    const path = norm(route);
    let best: { basePath: string; home?: string } = { basePath: "" };
    let bestLen = -1;
    for (const m of this.mounts) {
      if ((!m.basePath || path === m.basePath || path.startsWith(m.basePath + "/")) && m.basePath.length > bestLen) {
        best = { basePath: m.basePath, home: m.home };
        bestLen = m.basePath.length;
      }
    }
    return best;
  }

  private load(directory: string): void {
    for (const file of yamlFiles(directory)) {
      const data = readYaml(file) as Json | undefined;
      if (!data || typeof data !== "object") continue;
      if (data["type"] === "UI") {
        const home = typeof data["home"] === "string" ? norm(data["home"]) : "";
        this.mounts.push({ basePath: norm((data["basePath"] ?? data["base_path"]) as string), home: home || undefined, file });
        continue;
      }
      const isRoutes = basename(file).replace(/\.ya?ml$/, "") === "routes" || data["type"] === "Routes";
      if (!isRoutes || !Array.isArray(data["routes"])) continue;
      const base = norm(data["basePath"] as string);
      const add = (raw: Json, parent?: string) => {
        const route = [base, parent ?? "", norm(raw["route"] as string)].filter(Boolean).join("/");
        const entry = stripUndefined({
          route,
          layout: (raw["layout"] ?? raw["definition"]) as string | undefined,
          viewModel: (raw["viewModel"] ?? raw["view_model"]) as string | undefined,
          state: raw["state"] as Json | undefined,
          appState: raw["appState"] as Json | undefined,
          fixedParams: raw["fixedParams"] as Json | undefined,
          defaultParams: raw["defaultParams"] as Json | undefined,
          data: raw["data"],
          appData: raw["appData"],
          access: raw["access"] as AccessGate | undefined,
          parent,
          defaultChild: (raw["defaultChild"] ?? raw["default_child"]) as string | undefined,
          show: raw["show"] as string | undefined,
          display: raw["display"] as RouteEntry["display"],
          title: raw["title"] !== undefined && raw["title"] !== null ? String(raw["title"]) : undefined,
          kind: kindOf(raw, route),
        }) as RouteEntry;
        this.entries.push(entry);
        for (const child of (raw["children"] as Json[]) ?? []) add(child, route);
      };
      for (const raw of data["routes"] as Json[]) add(raw);
    }
  }

  match(route: string | null | undefined): RouteMatch | undefined {
    const parts = norm(route) === "" ? [] : norm(route).split("/");
    let best: RouteMatch | undefined;
    let bestScore = -1;
    for (const entry of this.entries) {
      const pattern = entry.route === "" ? [] : entry.route.split("/");
      if (pattern.length !== parts.length) continue;
      const params: Json = {};
      let score = 0;
      let ok = true;
      pattern.forEach((p, i) => {
        if (!ok) return;
        if (p.startsWith(":")) params[p.slice(1)] = decodeURIComponent(parts[i]!);
        else if (p.startsWith("{") && p.endsWith("}")) params[p.slice(1, -1)] = decodeURIComponent(parts[i]!);
        else if (p === parts[i]) score += 2;
        else ok = false;
      });
      if (ok && score > bestScore) {
        best = { entry, pathParams: params };
        bestScore = score;
      }
    }
    return best;
  }

  /**
   * MOUNT-RELATIVE CONTENT LOAD: the absolute route a content load names relative to the base path
   * of the `type: UI` mount it consumed, or undefined when `route` resolves as it is.
   *
   * The shell of a mount at `basePath: gallery` aims its content slot at `homeRoute: /badge` with
   * `homeConsumedRoute: /gallery` (a deep link, the mount's `home:`), so the renderer loads route
   * `/badge` with consumedRoute `/gallery`; the mount's pages are registered under the base path
   * (`gallery/badge`), so the consumed route is put back in front — what the shell told the renderer,
   * and what Java resolves (it serves the YAML UI at its own base url, routes relative). Only when
   * `route` matches no entry and the prefixed one does. Mirrors Python's `mount_relative_route` and
   * .NET's `RouteRegistry.MountRelativeRoute`.
   */
  mountRelativeRoute(route: string | null | undefined, consumedRoute: string | null | undefined): string | undefined {
    const consumed = norm(consumedRoute);
    const relative = norm(route);
    if (!consumed || !relative || consumed === "_empty" || ["_empty", "_no_route", "_no_home_route"].includes(relative)) return undefined;
    if (relative === consumed || relative.startsWith(consumed + "/")) return undefined;
    if (this.match(relative)) return undefined;
    const joined = consumed + "/" + relative;
    if (!this.match(joined) || !this.mounts.some((m) => m.basePath === consumed)) return undefined;
    return "/" + consumed + "/" + trimSlashes(route ?? "");
  }

  /** The entry answering `path` preceded by its `parent` ancestors, outermost first. */
  chain(path: string | null | undefined): RouteEntry[] {
    const m = this.match(path);
    if (!m) return [];
    const byRoute = new Map(this.entries.map((e) => [e.route, e] as const));
    const out = [m.entry];
    const seen = new Set([m.entry.route]);
    let entry = m.entry;
    while (entry.parent && entry.parent.trim()) {
      const parent = byRoute.get(norm(entry.parent));
      if (!parent || seen.has(parent.route)) break;
      seen.add(parent.route);
      out.unshift(parent);
      entry = parent;
    }
    return out;
  }

  /** The top-level `title:` of a layout file named by a route's `layout:` (relative to the specs
   * directory), or undefined — the trail's name for a level that declares none of its own (Java's
   * RouteTrail.definitionTitleOf). */
  definitionTitleOf(definition: string | null | undefined): string | undefined {
    if (!this.directory || !definition || !definition.trim()) return undefined;
    const file = resolve(this.directory, definition.trim().replace(/^\/+/, ""));
    const root = resolve(this.directory);
    if (!file.startsWith(root + sep) || !existsSync(file)) return undefined;
    const data = readYaml(file) as Json | undefined;
    const title = data && typeof data === "object" && !Array.isArray(data) ? data["title"] : undefined;
    return typeof title === "string" && title.trim() ? title : undefined;
  }

  /** The state a route seeds: fixed > client state > path > query > defaults. */
  static params(match: RouteMatch, clientState: Json, query: Json = {}): Json {
    return { ...(match.entry.defaultParams ?? {}), ...(match.entry.state ?? {}), ...query, ...match.pathParams, ...clientState, ...(match.entry.fixedParams ?? {}) };
  }
}

/** A loaded page definition. */
export interface YamlSpec {
  layout: Json;
  viewModel?: string;
  actions: Json[];
  refusedActions: string[];
  triggers: Json[];
  pageType?: string;
  confirmOnNavigationIfDirty: boolean;
  hiddenFields: string[];
  /** What its access keys hide or lock for the caller: of those the server says the value, never the request. */
  lockedFields: string[];
  /** Every REST call the page declares: its actions', a select's options, a listing's rows. */
  sources: DeclaredSource[];
}

/** A REST source a definition-only page declares, by the surface it feeds. */
export interface DeclaredSource {
  kind: "action" | "options" | "rows";
  id: string;
  source: RestDataSource;
}

/** A source node: a bare string is a catalogue reference, an object an inline call and/or a `ref`. */
export function restSourceOf(raw: unknown): RestDataSource | undefined {
  if (typeof raw === "string" && raw.trim()) return { ref: raw.trim() };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Json;
  const s = (k: string) => (r[k] === undefined || r[k] === null || String(r[k]) === "" ? undefined : String(r[k]));
  return {
    ref: s("ref")?.trim(),
    url: s("url"),
    method: s("method"),
    headers: r["headers"] && typeof r["headers"] === "object" ? Object.fromEntries(Object.entries(r["headers"] as Json).map(([k, v]) => [k, String(v)])) : undefined,
    body: s("body"),
    itemsPath: s("itemsPath"),
    valuePath: s("valuePath"),
    labelPath: s("labelPath"),
    proxy: r["proxy"] === true,
    sample: r["sample"],
  };
}

/** The sources a definition declares (Java's SeededYamlPage.declaredRestSources). */
function declaredSources(layout: unknown, actions: Json[]): DeclaredSource[] {
  const out: DeclaredSource[] = [];
  for (const a of actions) {
    const ra = a["restAction"] as Json | undefined;
    const source = restSourceOf(ra?.["source"]);
    if (source) out.push({ kind: "action", id: String(a["id"] ?? ""), source });
  }
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== "object") return;
    const node = n as Json;
    if (node["type"] === "FormField" && node["optionsSource"] && node["id"]) {
      const s = restSourceOf(node["optionsSource"]);
      if (s) out.push({ kind: "options", id: String(node["id"]), source: s });
    } else if (node["type"] === "Listing" && node["rowsSource"]) {
      const s = restSourceOf(node["rowsSource"]);
      if (s) out.push({ kind: "rows", id: String(node["id"] ?? "crud"), source: s });
    } else if (node["type"] === "Kanban" && node["rowsSource"]) {
      const s = restSourceOf(node["rowsSource"]);
      if (s) out.push({ kind: "rows", id: String(node["id"] ?? "kanban"), source: s });
    }
    for (const v of Object.values(node)) if (typeof v === "object") walk(v);
  };
  walk(layout);
  return out;
}

const TRIGGER_TYPES: Record<string, string> = {
  OnLoadTrigger: "OnLoad",
  OnCustomEventTrigger: "OnCustomEvent",
  OnValueChangeTrigger: "OnValueChange",
  OnSuccessTrigger: "OnSuccess",
  OnErrorTrigger: "OnError",
  AutoSaveTrigger: "AutoSave",
};

/** What a field type may supply to each target (a GridColumn has no options; a FormField takes the tones of a status badge since 3.4). */
const FIELD_TYPE_ATTRIBUTES: Record<string, string[]> = {
  GridColumn: ["label", "dataType", "stereotype", "style", "cssClasses", "align", "width", "autoWidth", "tones"],
  FormField: ["label", "dataType", "stereotype", "placeholder", "description", "required", "readOnly", "options", "optionsSource", "min", "max", "step", "colspan", "style", "cssClasses", "tones"],
};
const ALL_FIELD_TYPE_ATTRIBUTES = [...new Set(Object.values(FIELD_TYPE_ATTRIBUTES).flat())];

function isEmptyAttribute(v: unknown): boolean {
  return v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0);
}

export class YamlSpecs {
  private readonly partials = new Map<string, Json>();
  private readonly components = new Map<string, Json>();
  /** The field type catalogue (types.yaml / `type: Types`), by id. */
  readonly fieldTypes = new Map<string, Json>();
  private readonly warnedTypes = new Set<string>();

  constructor(
    readonly directory: string | null,
    readonly routes: RouteRegistry,
  ) {
    if (!directory) return;
    for (const file of yamlFiles(directory)) {
      const data = readYaml(file) as Json | undefined;
      if (!data || typeof data !== "object") continue;
      const rel = relative(directory, file).replace(/\\/g, "/");
      if (rel.startsWith("partials/") || data["type"] === "Partial") {
        this.partials.set(rel.replace(/^partials\//, "").replace(/\.ya?ml$/, ""), data);
      }
      const isTypes = basename(file).replace(/\.ya?ml$/, "") === "types" || (!Array.isArray(data) && data["type"] === "Types");
      if (isTypes) {
        const nodes = Array.isArray(data) ? (data as unknown as Json[]) : ((data["types"] as Json[]) ?? []);
        for (const n of nodes) if (n && typeof n === "object" && String(n["id"] ?? "").trim()) this.fieldTypes.set(String(n["id"]).trim(), n);
      }
      if (basename(file).replace(/\.ya?ml$/, "") === "components" || data["type"] === "Components") {
        for (const c of (data["components"] as Json[]) ?? []) if (c["name"]) this.components.set(String(c["name"]), c);
      }
    }
  }

  /** Whether a partial of that name exists (`specs/ui/partials/<name>.yaml`). */
  hasPartial(name: string): boolean {
    return this.partials.has(name);
  }

  /** Whether the business component catalogue (components.yaml) holds that name. */
  hasComponent(name: string): boolean {
    return this.components.has(name);
  }

  /**
   * A layout authored as TEXT (the visual editor's preview, an agent's definition) prepared like a
   * served page's: partials and component refs spliced in, field types applied, access keys
   * applied for the caller.
   */
  prepareLayout(node: unknown, authorized: (g: AccessGate | undefined) => boolean): Json {
    return this.guard(this.withFieldTypes(this.expand(node, [])), authorized, [], []) as Json;
  }

  /** The definition a route renders, as the caller sees it. */
  specFor(route: string | null | undefined, authorized: (g: AccessGate | undefined) => boolean): YamlSpec | undefined {
    if (!this.directory) return undefined;
    // never a file other than the route's own (see hasUnsafeSegments)
    if (hasUnsafeSegments(route)) return undefined;
    const match = this.routes.match(route);
    let file: string | undefined;
    if (match?.entry.layout) file = join(this.directory, match.entry.layout);
    else {
      // by convention, never a file outside the specs directory
      const conventional = resolve(this.directory, (norm(route) || "index") + ".yaml");
      if (conventional.startsWith(resolve(this.directory) + sep) && existsSync(conventional)) file = conventional;
    }
    if (!file || !existsSync(file)) return undefined;
    const data = readYaml(file) as Json | undefined;
    if (!data || typeof data !== "object") return undefined;
    const layoutNode = (data["layout"] ?? data) as Json;
    // a catalogue (routes.yaml, sources.yaml and its headers, an environment…) is no page: served
    // by convention it went out whole, as the members of a Div
    if (!isPageLayout(layoutNode)) return undefined;
    const hidden: string[] = [];
    const locked: string[] = [];
    const layout = this.guard(this.withFieldTypes(this.expand(layoutNode, [])), authorized, hidden, locked) as Json;
    const declared = (data["actions"] as Json[]) ?? (layoutNode["actions"] as Json[]) ?? [];
    const actions: Json[] = [];
    const refused: string[] = [];
    for (const a of declared) {
      if (!authorized(a["access"] as AccessGate | undefined)) {
        refused.push(String(a["id"]));
        continue;
      }
      actions.push(actionDto(a));
    }
    return {
      layout,
      viewModel: (data["viewModel"] as string) ?? match?.entry.viewModel,
      actions,
      refusedActions: refused,
      triggers: ((data["triggers"] as Json[]) ?? []).map(triggerDto),
      pageType: data["pageType"] as string | undefined,
      confirmOnNavigationIfDirty: Boolean(layoutNode["confirmOnNavigationIfDirty"] ?? data["confirmOnNavigationIfDirty"]),
      hiddenFields: hidden,
      lockedFields: [...new Set([...hidden, ...locked])],
      sources: declaredSources(layout, declared.filter((a) => !refused.includes(String(a["id"])))),
    };
  }

  /** Partials and component refs resolved (a partial's content spliced where it is named). */
  private expand(node: unknown, chain: string[]): unknown {
    if (Array.isArray(node)) {
      const out: unknown[] = [];
      for (const item of node) {
        if (item && typeof item === "object" && (item as Json)["type"] === "Partial") {
          const ref = String((item as Json)["ref"] ?? "");
          const partial = this.partials.get(ref) ?? this.partialByPath(ref);
          if (!partial || chain.includes(ref) || chain.length > 20) continue;
          const content = isPartialDocument(partial) ? (partial["content"] as unknown[]) : partial["layout"] ? [partial["layout"]] : [partial];
          out.push(...(this.expand(content, [...chain, ref]) as unknown[]));
        } else out.push(this.expand(item, chain));
      }
      return out;
    }
    if (node && typeof node === "object") {
      const n = node as Json;
      if (n["type"] === "ComponentRef") {
        const entry = this.components.get(String(n["ref"] ?? ""));
        if (!entry || chain.includes("component:" + n["ref"])) return { type: "Text", text: `Unknown business component: ${n["ref"]}` };
        return this.expand(entry["component"], [...chain, "component:" + n["ref"]]);
      }
      const out: Json = {};
      for (const [k, v] of Object.entries(n)) out[k] = this.expand(v, chain);
      return out;
    }
    return node;
  }

  /**
   * A partial named by its FILE (`ref: specs/ui/gallery/tpl/rooms-list.yaml`), read relative to the
   * specs directory — the `specs/ui/` prefix (and a `classpath:` / leading slash) optional, as in
   * Java's PartialRegistry.candidatePaths. Never outside the specs directory.
   */
  private partialByPath(ref: string): Json | undefined {
    if (!this.directory || !/\.ya?ml$/.test(ref)) return undefined;
    const path = ref.replace(/^(classpath:)?\/+/, "").replace(/^specs\/ui\//, "");
    const root = resolve(this.directory);
    const file = resolve(root, path);
    if (!file.startsWith(root + sep) || !existsSync(file)) return undefined;
    const data = readYaml(file);
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Json) : undefined;
  }

  /** `fieldType:` references resolved: the type's attributes are defaults, the node's own win. */
  withFieldTypes(node: unknown): unknown {
    if (Array.isArray(node)) return node.map((n) => this.withFieldTypes(n));
    if (!node || typeof node !== "object") return node;
    const out: Json = {};
    for (const [k, v] of Object.entries(node as Json)) if (k !== "fieldType") out[k] = this.withFieldTypes(v);
    const ref = (node as Json)["fieldType"];
    if (typeof ref === "string") {
      const entry = this.fieldTypes.get(ref.trim());
      if (!entry) {
        if (!this.warnedTypes.has(ref)) {
          this.warnedTypes.add(ref);
          console.warn("[mateu]", `Unknown field type '${ref}' (on '${String(out["id"] ?? "")}') — rendered as declared. Declare it in specs/ui/types.yaml.`);
        }
      } else {
        for (const key of FIELD_TYPE_ATTRIBUTES[String(out["type"] ?? "")] ?? ALL_FIELD_TYPE_ATTRIBUTES) {
          if (!isEmptyAttribute(entry[key]) && (out[key] === undefined || out[key] === null)) out[key] = structuredClone(entry[key]);
        }
      }
    }
    return out;
  }

  /** Access keys applied for the caller: eyesOnly drops, readOnlyUnless / disabledUnless lock. */
  private guard(node: unknown, authorized: (g: AccessGate | undefined) => boolean, hidden: string[], locked: string[]): unknown {
    if (Array.isArray(node)) {
      return node
        .filter((item) => {
          if (item && typeof item === "object" && !authorized((item as Json)["eyesOnly"] as AccessGate)) {
            hidden.push(...idsIn(item)); // it, and what it holds
            return false;
          }
          return true;
        })
        .map((item) => this.guard(item, authorized, hidden, locked));
    }
    if (node && typeof node === "object") {
      const out: Json = {};
      for (const [k, v] of Object.entries(node as Json)) {
        if (k === "eyesOnly") continue;
        if (k === "readOnlyUnless") {
          if (!authorized(v as AccessGate)) {
            out["readOnly"] = true;
            locked.push(...idsIn(node));
          }
          continue;
        }
        if (k === "disabledUnless") {
          if (!authorized(v as AccessGate)) {
            out["disabled"] = true;
            locked.push(...idsIn(node));
          }
          continue;
        }
        out[k] = this.guard(v, authorized, hidden, locked);
      }
      return out;
    }
    return node;
  }
}

/** The ids of a node of a layout, and of what it holds. */
function idsIn(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(idsIn);
  if (!node || typeof node !== "object") return [];
  const { id } = node as Json;
  return [...(typeof id === "string" ? [id] : []), ...Object.values(node).flatMap(idsIn)];
}

function triggerDto(t: Json): Json {
  const type = TRIGGER_TYPES[String(t["type"])] ?? String(t["type"]);
  const out: Json = { ...t, type };
  if (type === "OnCustomEvent" && !out["source"]) out["source"] = "SELF";
  return out;
}

function actionDto(a: Json): Json {
  const out: Json = { id: a["id"], validationRequired: a["validationRequired"] === true };
  for (const k of ["confirmationRequired", "background", "sse", "timeoutMillis", "idempotent", "href", "js", "confirmationTexts", "customEvent", "rowsSelectedRequired"]) {
    if (a[k] !== undefined) out[k] = a[k];
  }
  // what the pressed button says while the action runs: trimmed, translated for this request
  const busyLabel = busyLabelOf(a["busyLabel"]);
  if (busyLabel !== undefined) out["busyLabel"] = busyLabel;
  if (a["restAction"]) {
    const ra = { ...(a["restAction"] as Json) };
    const source = ra["source"] as Json | undefined;
    if (source && source["proxy"]) {
      // a proxied source's headers and body never reach the client (Java's forTheClient)
      const { headers: _h, body: _b, ...rest } = source;
      void _h;
      void _b;
      ra["source"] = rest;
    }
    out["restAction"] = ra;
  }
  if (Array.isArray(a["steps"])) out["commands"] = (a["steps"] as Json[]).map(stepCommand);
  return out;
}

const CONTAINER_KEYS = new Set(["content", "children"]);

/** Types whose children the server lifts from a NAMED member into the wire children (the expander's CHILDREN_KEY). */
const CHILDREN_KEY: Record<string, string> = {
  HeroSection: "content",
  DashboardLayout: "items",
  DashboardPanel: "content",
  Scoreboard: "metrics",
  TabLayout: "tabs",
  Tab: "content",
  Notice: "content",
};

/** Types an authored YAML node takes the reference DTO's non-zero defaults for (the rest travel as authored). */
const YAML_DEFAULTS = new Set(["FormField", "Crud", "FormLayout", "Popover", "Skeleton"]);

/** Members that hold a MAP, never a component — even when the map happens to carry a `type` key (an Element's `attributes: {type: button}`). */
const MAP_KEYS = new Set(["attributes", "on", "data", "parameters", "itemData", "state", "appState", "initialValue", "payload",
  // a Form header's switcher: its `type` (object | context) is the switcher's, not a component type
  "recordSwitcher"]);

/** The leave actions a toolbar draws as tertiary (FormMapper.resolveStyle). */
function isLeaveAction(id: unknown): boolean {
  if (typeof id !== "string") return false;
  return id === "cancel" || id === "back" || id === "backToList" || /^cancel-/.test(id);
}

/**
 * An authored Button (ButtonMapper): a RouteLink `actionable` NAVIGATES — its route becomes the
 * button's `route` and, with no `actionId`, the label's camelCase is its id; a button with neither
 * is INERT (no action id).
 */
function authoredButton(n: Json): Json {
  const { actionable, ...button } = n as Json & { actionable?: Json };
  const out: Json = { ...button };
  if (actionable && actionable["type"] === "RouteLink" && actionable["route"]) out["route"] = actionable["route"];
  if (!out["actionId"] && actionable && typeof out["label"] === "string") out["actionId"] = camelcasize(out["label"] as string);
  if (!out["actionId"]) delete out["actionId"];
  return out;
}

/** A toolbar entry as the wire carries it: button METADATA (not a ClientSide component). */
function toolbarButton(mapper: Mapper, node: unknown): unknown {
  if (!node || typeof node !== "object") return node;
  const n = node as Json;
  if (n["type"] === "ButtonGroup") return buttonGroupDto(n, (b) => toolbarButton(mapper, b) as Json);
  if (n["type"] !== "Button") return node;
  const out = authoredButton(n);
  if (typeof out["label"] === "string") out["label"] = mapper.T(out["label"] as string);
  if (!out["buttonStyle"] && isLeaveAction(out["actionId"])) out["buttonStyle"] = "tertiary";
  return out;
}

/** Whether a partial file's root is the "several components" document (no `type`, or `type: Partial`, and a
 * `content:` list) whose components are spliced where it is named; any other root IS one component
 * (Java's YamlPartials.isPartialDocument). */
function isPartialDocument(root: Json): boolean {
  return (root["type"] === undefined || root["type"] === null || root["type"] === "Partial") && Array.isArray(root["content"]);
}

/** A YAML component node → the wire. */
export function mapYamlNode(mapper: Mapper, node: unknown): ComponentDto {
  const { note: _note, ...n } = (node ?? {}) as Json;
  void _note;
  const type = String(n["type"] ?? "Div");
  if (type === "Listing") return mapYamlListing(mapper, n);
  if (type === "Form" && n["template"]) return mapYamlNode(mapper, withTemplate(n));
  if (type === "FoldoutLayout") return mapYamlFoldout(mapper, n);
  // read into the fluent components: resolved by the host like the ones built in code
  if (type === "ContentSlot" || type === "MicroFrontend") {
    const { type: _t, ...rest } = n;
    void _t;
    return mapper.mapComponent({ wireType: type, ...rest } as unknown as Parameters<Mapper["mapComponent"]>[0]);
  }
  if (type === "Button") return mapYamlNode(mapper, { ...authoredButton(n), type: "__Button" });
  const special = mapSpecialYaml(n, (c) => mapYamlNode(mapper, c));
  if (special) return special;
  const envelope = { id: n["id"] as string, style: n["style"] as string, cssClasses: n["cssClasses"] as string, slot: n["slot"] as string, sizing: n["sizing"] as string };
  const props: Json = {};
  let children: ComponentDto[] = [];
  const childrenKey = CHILDREN_KEY[type];
  for (const [k, v] of Object.entries(n)) {
    if (["type", "id", "style", "cssClasses", "slot", "sizing", "actions", "confirmOnNavigationIfDirty", "templateValues"].includes(k)) continue;
    if (k === childrenKey || (!childrenKey && CONTAINER_KEYS.has(k) && Array.isArray(v))) {
      children = (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]).map((c) => mapYamlNode(mapper, c));
      continue;
    }
    if (type === "Form" && (k === "toolbar" || k === "buttons") && Array.isArray(v)) {
      props[k] = v.map((b) => toolbarButton(mapper, b));
      continue;
    }
    if (MAP_KEYS.has(k)) {
      props[k] = v;
      continue;
    }
    props[k] = isComponentNode(v) ? mapYamlNode(mapper, v) : Array.isArray(v) && v.every(isComponentNode) && v.length ? v.map((c) => mapYamlNode(mapper, c)) : v;
  }
  const md = (t: string, p: Json) => (YAML_DEFAULTS.has(t) ? meta(t, p) : { type: t, ...stripUndefined(p) });
  switch (type) {
    case "FormField":
      return client(
        md("FormField", {
          ...props,
          fieldId: n["id"] ?? "",
          dataType: props["dataType"] ?? "string",
          stereotype: props["stereotype"] ?? "regular",
          optionsColumns: props["optionsColumns"] ?? 0,
          autocomplete: mapper.inputPurpose(props["autocomplete"] as string | undefined, String(props["stereotype"] ?? "regular"), props["readOnly"] === true),
          sliderMax: props["sliderMax"] ?? 0,
          label: typeof props["label"] === "string" ? mapper.T(props["label"] as string) : props["label"],
          ...formFieldExtras(n),
        }),
        envelope,
      );
    case "Text":
      return client(md("Text", { ...props, text: props["text"] === undefined || props["text"] === null ? props["text"] : String(props["text"]), container: props["container"] ?? "div" }), envelope);
    case "__Button":
      // buttonStyle none = not set (Java's WireEnums.toWire)
      if (props["buttonStyle"] === "none") delete props["buttonStyle"];
      return client(md("Button", { ...props, color: props["color"] ?? "normal" }), envelope);
    case "Badge":
      // an unset colour is "normal", as Java's Badge.color() answers (and the fluent Badge here)
      return client(md("Badge", { ...props, color: props["color"] || "normal" }), envelope);
    case "FormLayout":
      return client(md("FormLayout", { maxColumns: 100, autoResponsive: false, expandColumns: false, ...props }), { ...envelope, children });
    case "HorizontalLayout":
    case "VerticalLayout": {
      const metadata = md(type, type === "HorizontalLayout" ? { spacing: true, ...props } : props);
      return client(metadata, { ...envelope, style: layoutStyle(type, props, envelope.style), children: finishLayout(type, metadata, children) });
    }
    case "GridColumn":
      return client(gridColumnMetadata(props), envelope);
    case "CarouselLayout":
      // duration is a primitive in Java's record: 0 travels (a meaningful zero)
      return client(md(type, { ...props, duration: props["duration"] ?? 0 }), { ...envelope, children });
    case "HeroSection":
      if (props["tone"] === "auto") delete props["tone"];
      return client(md(type, props), { ...envelope, children });
    case "Form": {
      if (n["templateValues"]) props["template"] = n["templateValues"];
      expandFormHeader(props);
      // the wire records' discriminators (BadgeDto / KPIDto), as FormMapper writes them
      if (Array.isArray(props["badges"])) props["badges"] = (props["badges"] as Json[]).map((b) => ({ ...b, type: "Badge" }));
      if (Array.isArray(props["kpis"])) props["kpis"] = (props["kpis"] as Json[]).map((k) => ({ ...k, type: "KPIDto" }));
      // FormMapper sizes the avatar, appended after a `;` to whatever style it had
      const avatar = props["avatar"] as Json | undefined;
      if (avatar && typeof avatar === "object") props["avatar"] = { ...avatar, style: (typeof avatar["style"] === "string" ? avatar["style"] : "") + ";width: 4rem;height: 4rem;" };
      return client(md("Form", props), { ...envelope, children });
    }
    default:
      return client(md(type, props), { ...envelope, children });
  }
}

/**
 * A FoldoutLayout (FoldoutLayoutMapper): the `overview` a child in slot `overview`, each panel a
 * header in `metadata.panels` and its content a child in slot `panel-<index>` (its folded summary in
 * `summary-<index>`); badges travel as their texts.
 */
function mapYamlFoldout(mapper: Mapper, n: Json): ComponentDto {
  const { type: _t, content: _c, children: _ch, overview, panels, badges, ...fields } = n;
  void _t;
  void _c;
  void _ch;
  const envelope = { id: fields["id"] as string, style: fields["style"] as string, cssClasses: fields["cssClasses"] as string, slot: fields["slot"] as string };
  const props: Json = {};
  for (const [k, v] of Object.entries(fields)) if (!["id", "style", "cssClasses", "slot", "sizing"].includes(k)) props[k] = v;
  const kids: ComponentDto[] = [];
  if (isComponentNode(overview)) kids.push({ ...mapYamlNode(mapper, overview), slot: "overview" });
  props["panels"] = ((Array.isArray(panels) ? panels : []) as Json[]).map((panel, i) => {
    if (isComponentNode(panel["content"])) kids.push({ ...mapYamlNode(mapper, panel["content"]), slot: "panel-" + i });
    if (isComponentNode(panel["summary"])) kids.push({ ...mapYamlNode(mapper, panel["summary"]), slot: "summary-" + i });
    return stripUndefined({
      title: panel["title"],
      subtitle: panel["subtitle"],
      icon: panel["icon"],
      open: Boolean(panel["open"]),
      width: panel["width"],
      // no `open:` authored: open while it fits (the server's YAML default)
      autoOpen: panel["autoOpen"] === true || (panel["autoOpen"] === undefined && panel["open"] === undefined) ? true : undefined,
    });
  });
  if (Array.isArray(badges)) props["badges"] = (badges as Json[]).map((b) => b?.["text"]).filter((x) => typeof x === "string" && x.trim() !== "");
  return client({ type: "FoldoutLayout", orientation: "vertical", ...stripUndefined(props) }, { ...envelope, children: kids });
}

/**
 * A Form that fills a design-system page template: its slots laid out as ordinary components the
 * way the server's PageTemplates (and the browser expander, whose code this is) lays them out, the
 * template's own values on the Form metadata; a template that draws the header takes the form's.
 */
function withTemplate(n: Json): Json {
  const out: Json = { ...n, content: templateContentOf(n["template"], n["content"], n) };
  const template = templateMetadataOf(n["template"], n["title"]);
  if (template) {
    out["templateValues"] = template;
    if (templateOwnsHeader(n["template"])) {
      out["noHeader"] = true;
      out["toolbar"] = [];
    }
  }
  delete out["template"];
  return out;
}

/** The kind of page a template is (Java's PageTypeResolver.ofTemplate). */
const TEMPLATE_PAGE_TYPES: Record<string, string> = {
  CollectionDetailPage: "collection",
  DataManagementPage: "collection",
  DashboardLandingPage: "dashboard",
  WelcomePage: "landing",
  HeroSearchPage: "landing",
  MessagePage: "landing",
  ItemOverviewPage: "detail",
  GeneralOverviewPage: "detail",
  FoldoutPage: "detail",
  MultimediaContentPage: "detail",
  GuidedProcessPage: "process",
  AdvancedCreateEditPage: "form",
};

/** The page type a wrapped definition declares by shape: a filled template's kind, a listing, else a form. */
export function definitionPageType(layout: Json): string {
  const template = layout["type"] === "Form" ? (layout["template"] as Json | undefined) : undefined;
  const ofTemplate = template ? TEMPLATE_PAGE_TYPES[String(template["type"] ?? "")] : undefined;
  return ofTemplate ?? (layout["type"] === "Listing" ? "collection" : "form");
}

/** A `type: Listing` node (Java's fluent Listing as YamlUidlLoader reads it) → the wire's Crud. */
function mapYamlListing(mapper: Mapper, n: Json): ComponentDto {
  const nodes = (key: string) => ((n[key] as unknown[]) ?? []).filter(isComponentNode).map((c) => mapYamlNode(mapper, c));
  const columns = ((n["columns"] as Json[]) ?? [])
    .filter((c) => c && typeof c === "object")
    .map((c) => {
      const { type: _t, ...rest } = c;
      void _t;
      return stripUndefined({ ...rest, id: String(c["id"] ?? ""), label: String(c["label"] ?? c["id"] ?? "") });
    });
  const props: Json = {};
  for (const [k, v] of Object.entries(n)) {
    if (["type", "columns", "filters", "header", "footer", "preSearch", "toolbar", "groupActions"].includes(k)) continue;
    props[k] = v;
  }
  const listing = new ListingComponent({
    ...props,
    columns: columns as never,
    searchOnEnter: n["searchOnEnter"] ?? true,
    autoFocusOnSearchText: n["autoFocusOnSearchText"] ?? true,
    header: nodes("header") as never,
    footer: nodes("footer") as never,
    preSearch: nodes("preSearch") as never,
    toolbar: nodes("toolbar") as never,
    groupActions: nodes("groupActions") as never,
  });
  const filters = nodes("filters");
  if (filters.length) (listing as unknown as Json)["filters"] = filters.map((f) => f["metadata"]);
  return mapper.mapComponent(listing);
}


/** The window title of a definition-only page: its root's title interpolated, else the route. */
export function definitionWindowTitle(layout: Json, state: Json, route: string): string {
  const title = layout["title"];
  if (typeof title === "string" && title.trim()) {
    // `${route.x}`: the path parameters of every level of the route (the request's scope)
    const routeScope = chainParams();
    const valueOf = (expr: string) => {
      let key = expr.trim();
      if (key.startsWith("route.")) {
        const r = routeScope[key.slice(6)];
        return r === null || r === undefined || String(r).trim() === "" ? undefined : String(r);
      }
      if (key.startsWith("state.")) key = key.slice(6);
      const v = state[key];
      return v === null || v === undefined || String(v).trim() === "" ? undefined : String(v);
    };
    const placeholders = [...title.matchAll(/\$\{([^}]+)}/g)].map((m) => m[1]!);
    if (placeholders.every((p) => valueOf(p) !== undefined)) return title.replace(/\$\{([^}]+)}/g, (_m, p: string) => valueOf(p) ?? "");
  }
  for (const segment of norm(route).split("/").reverse()) {
    if (segment.trim() && !segment.startsWith(":") && !segment.startsWith("{") && !/^\d+$/.test(segment)) return humanizeConstant(segment);
  }
  return route;
}

/** The client validations of a definition's required fields. */
export function requiredFieldValidations(layout: unknown): Json[] {
  const out: Json[] = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== "object") return;
    const node = n as Json;
    if (node["type"] === "FormField" && node["required"] === true && typeof node["id"] === "string") {
      out.push({ condition: requiredCondition(`state['${node["id"]}']`), fieldId: node["id"], message: "Cannot be empty" });
    }
    for (const v of Object.values(node)) if (typeof v === "object") walk(v);
  };
  walk(layout);
  return out;
}
