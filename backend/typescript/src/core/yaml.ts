// UIs authored as DATA: `specs/ui/routes.yaml` (the authored route table), YAML page definitions,
// partials and the business-component catalogue — the ports' route_registry / yaml_spec_loader /
// yaml_preview. A YAML node already speaks the wire's member names, so it maps to the wire almost
// one to one; the few renames (a FormField's `id` → `fieldId`) and defaults live here.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative } from "node:path";
import { parse } from "yaml";
import { client, meta, stripUndefined, type ComponentDto, type Json } from "../dtos/build.js";
import type { AccessGate } from "../uidl/decorators.js";
import type { Mapper } from "./mapper/mapper.js";
import { humanizeConstant } from "./naming.js";
import { requiredCondition } from "./validation.js";
import { trimSlashes } from "./paths.js";

import type { RouteEntry } from "../uidl/routes.js";
export type { RouteEntry };

export interface RouteMatch {
  entry: RouteEntry;
  pathParams: Json;
}

function norm(route: string | null | undefined): string {
  return trimSlashes((route ?? "").split("?")[0]!);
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

/** The authored route table (routes.yaml and any `type: Routes` file). */
export class RouteRegistry {
  readonly entries: RouteEntry[] = [];

  /** `supplied`: the routes authored in CODE (RouteEntrySupplier), which routes.yaml overrides. */
  constructor(
    readonly directory: string | null,
    supplied: RouteEntry[] = [],
  ) {
    if (directory) this.load(directory);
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

  private load(directory: string): void {
    for (const file of yamlFiles(directory)) {
      const data = readYaml(file) as Json | undefined;
      if (!data || typeof data !== "object") continue;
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
}

const TRIGGER_TYPES: Record<string, string> = {
  OnLoadTrigger: "OnLoad",
  OnCustomEventTrigger: "OnCustomEvent",
  OnValueChangeTrigger: "OnValueChange",
  OnSuccessTrigger: "OnSuccess",
  OnErrorTrigger: "OnError",
  AutoSaveTrigger: "AutoSave",
};

export class YamlSpecs {
  private readonly partials = new Map<string, Json>();
  private readonly components = new Map<string, Json>();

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
      if (basename(file).replace(/\.ya?ml$/, "") === "components" || data["type"] === "Components") {
        for (const c of (data["components"] as Json[]) ?? []) if (c["name"]) this.components.set(String(c["name"]), c);
      }
    }
  }

  /** The definition a route renders, as the caller sees it. */
  specFor(route: string | null | undefined, authorized: (g: AccessGate | undefined) => boolean): YamlSpec | undefined {
    if (!this.directory) return undefined;
    const match = this.routes.match(route);
    let file: string | undefined;
    if (match?.entry.layout) file = join(this.directory, match.entry.layout);
    else {
      const conventional = join(this.directory, (norm(route) || "index") + ".yaml");
      if (existsSync(conventional)) file = conventional;
    }
    if (!file || !existsSync(file)) return undefined;
    const data = readYaml(file) as Json | undefined;
    if (!data || typeof data !== "object") return undefined;
    const layoutNode = (data["layout"] ?? data) as Json;
    const hidden: string[] = [];
    const layout = this.guard(this.expand(layoutNode, []), authorized, hidden) as Json;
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
    };
  }

  /** Partials and component refs resolved (a partial's content spliced where it is named). */
  private expand(node: unknown, chain: string[]): unknown {
    if (Array.isArray(node)) {
      const out: unknown[] = [];
      for (const item of node) {
        if (item && typeof item === "object" && (item as Json)["type"] === "Partial") {
          const ref = String((item as Json)["ref"] ?? "");
          const partial = this.partials.get(ref);
          if (!partial || chain.includes(ref) || chain.length > 20) continue;
          const content = (partial["content"] as unknown[]) ?? (partial["layout"] ? [partial["layout"]] : []);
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

  /** Access keys applied for the caller: eyesOnly drops, readOnlyUnless / disabledUnless lock. */
  private guard(node: unknown, authorized: (g: AccessGate | undefined) => boolean, hidden: string[]): unknown {
    if (Array.isArray(node)) {
      return node
        .filter((item) => {
          if (item && typeof item === "object" && !authorized((item as Json)["eyesOnly"] as AccessGate)) {
            const id = (item as Json)["id"];
            if (typeof id === "string") hidden.push(id);
            return false;
          }
          return true;
        })
        .map((item) => this.guard(item, authorized, hidden));
    }
    if (node && typeof node === "object") {
      const out: Json = {};
      for (const [k, v] of Object.entries(node as Json)) {
        if (k === "eyesOnly") continue;
        if (k === "readOnlyUnless") {
          if (!authorized(v as AccessGate)) out["readOnly"] = true;
          continue;
        }
        if (k === "disabledUnless") {
          if (!authorized(v as AccessGate)) out["disabled"] = true;
          continue;
        }
        out[k] = this.guard(v, authorized, hidden);
      }
      return out;
    }
    return node;
  }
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

function stepCommand(step: Json): Json {
  switch (step["type"]) {
    case "Navigate":
      return { type: "NavigateTo", data: step["route"] };
    case "RunAction":
      return { type: "RunAction", data: { actionId: step["actionId"], parameters: step["parameters"] } };
    case "Message":
      return { type: "ShowMessage", data: step };
    default:
      return { type: String(step["type"]), data: step };
  }
}

const CONTAINER_KEYS = new Set(["content", "children"]);

/** A YAML component node → the wire. */
export function mapYamlNode(mapper: Mapper, node: unknown): ComponentDto {
  const n = (node ?? {}) as Json;
  const type = String(n["type"] ?? "Div");
  const props: Json = {};
  let children: ComponentDto[] = [];
  for (const [k, v] of Object.entries(n)) {
    if (["type", "id", "style", "cssClasses", "slot", "actions", "confirmOnNavigationIfDirty"].includes(k)) continue;
    if (CONTAINER_KEYS.has(k) && Array.isArray(v)) {
      children = v.map((c) => mapYamlNode(mapper, c));
      continue;
    }
    props[k] = isComponentNode(v) ? mapYamlNode(mapper, v) : Array.isArray(v) && v.every(isComponentNode) && v.length ? v.map((c) => mapYamlNode(mapper, c)) : v;
  }
  switch (type) {
    case "FormField":
      return client(
        meta("FormField", {
          ...props,
          fieldId: n["id"] ?? "",
          dataType: props["dataType"] ?? "string",
          stereotype: props["stereotype"] ?? "regular",
          optionsColumns: props["optionsColumns"] ?? 0,
          sliderMax: props["sliderMax"] ?? 0,
          label: typeof props["label"] === "string" ? mapper.T(props["label"] as string) : props["label"],
        }),
        { id: n["id"] as string, style: n["style"] as string, cssClasses: n["cssClasses"] as string },
      );
    case "Text":
      return client(meta("Text", { ...props, container: props["container"] ?? "div" }), { id: n["id"] as string, style: n["style"] as string });
    case "Button":
      return client(meta("Button", { ...props, color: props["color"] ?? "normal" }), { id: n["id"] as string, style: n["style"] as string });
    case "FormLayout":
      return client(meta("FormLayout", { maxColumns: 100, autoResponsive: false, expandColumns: false, ...props }), { id: n["id"] as string, style: n["style"] as string, children });
    case "HorizontalLayout":
      return client(meta("HorizontalLayout", { spacing: true, ...props }), { id: n["id"] as string, style: n["style"] as string, children });
    default:
      return client(meta(type, props), { id: n["id"] as string, style: n["style"] as string, cssClasses: n["cssClasses"] as string, children });
  }
}

function isComponentNode(v: unknown): boolean {
  return !!v && typeof v === "object" && !Array.isArray(v) && typeof (v as Json)["type"] === "string";
}

/** The window title of a definition-only page: its root's title interpolated, else the route. */
export function definitionWindowTitle(layout: Json, state: Json, route: string): string {
  const title = layout["title"];
  if (typeof title === "string" && title.trim()) {
    const valueOf = (expr: string) => {
      let key = expr.trim();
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
