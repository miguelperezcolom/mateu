// The REST source catalogue — every endpoint the screens consume, declared once (Java's
// RestSourceRegistry, .NET RestSourceRegistry, Python rest_source_registry). Two producers, one
// table: the code half (`restSources` handler option) and the AUTHORED half, `specs/ui/sources.yaml`
// plus any `type: Sources` file, merged on top — authored wins, replacing an entry outright. Names
// are global. The active deployment environment (`environments/<name>.yaml`, `type: Environment`)
// re-points named sources on top of everything, so the wire and the proxy both see it.
import { existsSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { kindOfUnreadable, readSpec } from "./unreadable.js";
import type { Json } from "../dtos/build.js";

/** A REST call: where it goes and where the values are in its answer. */
export interface RestDataSource {
  ref?: string;
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  itemsPath?: string;
  valuePath?: string;
  labelPath?: string;
  proxy?: boolean;
  sample?: unknown;
  forEachSelectedRow?: boolean;
  /** Set from the catalogue entry it names, never read from a page: its calls wait for the user to confirm who
   *  they are (`RestSourceEntry.stepUp`). */
  stepUp?: { maxAge: string; method: string };
  /** Set when the file that declares the sources cannot be read: none is called. */
  unreadable?: string;
}

export type RestSourceProvenance = "generate" | "existing" | "auto";

/** A named catalogue entry. */
export interface RestSourceEntry {
  name: string;
  source: RestDataSource;
  provenance?: RestSourceProvenance;
  fields?: Record<string, string>;
  totalPath?: string;
  description?: string;
  sample?: unknown;
  /**
   * Every call of this source waits for the user to confirm who they are (`stepUp: true`, or `{maxAge, method}`).
   * Such a source is always proxied: a call the browser made itself could not be held.
   */
  stepUp?: unknown;
}

/** Whether an entry declares step-up: `true`, or `{maxAge, method}`. */
const stepsUp = (e: RestSourceEntry): boolean => e.stepUp !== undefined && e.stepUp !== null && e.stepUp !== false;

function policyOf(e: RestSourceEntry): { maxAge: string; method: string } | undefined {
  if (!stepsUp(e)) return undefined;
  const d = (typeof e.stepUp === "object" ? e.stepUp : {}) as { maxAge?: string; max_age?: string; method?: string };
  return { maxAge: d.maxAge || d.max_age || "PT5M", method: d.method || "" };
}

/** What a deployment environment changes about one source (never a secret). */
export interface SourceOverride {
  baseUrl?: string;
  url?: string;
  headers?: Record<string, string>;
  proxy?: boolean;
}

const yamlFiles = (dir: string): string[] => {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...yamlFiles(full));
    else if ([".yaml", ".yml"].includes(extname(name))) out.push(full);
  }
  return out;
};

// `<<:` merge keys over anchors resolve as on every other backend
const read = (file: string): unknown => readSpec(file, null, { merge: true }).data;

const text = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const strMap = (v: unknown): Record<string, string> =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Json).map(([k, x]) => [k, String(x)])) : {};

/** The effective provenance, never `auto`: relative = ours to build, another origin = somebody else's. */
export function effectiveProvenance(entry: RestSourceEntry): "generate" | "existing" {
  if (entry.provenance && entry.provenance !== "auto") return entry.provenance;
  const url = (entry.source.url ?? "").trim();
  return url.startsWith("//") || /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(url) ? "existing" : "generate";
}

/** One authored entry: the keys ARE the record's, the request nested under `source:`. */
export function entryOf(node: unknown): RestSourceEntry | undefined {
  if (!node || typeof node !== "object") return undefined;
  const n = node as Json;
  const name = text(n["name"]).trim();
  if (!name) return undefined;
  const raw = (n["source"] && typeof n["source"] === "object" ? n["source"] : {}) as Json;
  const declared = text(n["provenance"]).trim();
  return {
    name,
    source: {
      ref: text(raw["ref"]) || undefined,
      url: text(raw["url"]),
      method: text(raw["method"]) || "GET",
      headers: strMap(raw["headers"]),
      body: text(raw["body"]) || undefined,
      itemsPath: text(raw["itemsPath"]) || undefined,
      valuePath: text(raw["valuePath"]) || "value",
      labelPath: text(raw["labelPath"]) || "label",
      proxy: raw["proxy"] === true,
      sample: raw["sample"],
    },
    provenance: declared === "generate" || declared === "existing" ? declared : "auto",
    fields: strMap(n["fields"]),
    totalPath: text(n["totalPath"]) || undefined,
    description: text(n["description"]) || undefined,
    sample: n["sample"],
    stepUp: n["stepUp"] ?? n["step_up"],
  };
}

/** `url` moved to `baseUrl`: an absolute url keeps its path and query; a relative one gets the base prepended. */
export function rebase(url: string | undefined, baseUrl: string): string {
  const base = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  if (!url || !url.trim()) return base;
  const schemeEnd = url.indexOf("://");
  let rest: string;
  if (schemeEnd > 0) {
    const pathStart = url.indexOf("/", schemeEnd + 3);
    rest = pathStart < 0 ? "" : url.slice(pathStart);
  } else rest = url.startsWith("/") ? url : "/" + url;
  return base + rest;
}

function overlayEntry(entry: RestSourceEntry, o: SourceOverride): RestSourceEntry {
  let url = entry.source.url;
  if (o.url && o.url.trim()) url = o.url;
  else if (o.baseUrl && o.baseUrl.trim()) url = rebase(url, o.baseUrl);
  return {
    ...entry,
    source: { ...entry.source, url, headers: { ...(entry.source.headers ?? {}), ...(o.headers ?? {}) }, proxy: o.proxy ?? entry.source.proxy },
  };
}

const CREDENTIAL = /authorization|api-?key|token|secret/i;

/** The environments the specs directory declares, by name. */
export function environments(directory: string | null): Map<string, Record<string, SourceOverride>> {
  const out = new Map<string, Record<string, SourceOverride>>();
  if (!directory) return out;
  for (const file of yamlFiles(directory)) {
    const root = read(file) as Json | undefined;
    if (!root || typeof root !== "object" || Array.isArray(root)) continue;
    const rel = relative(directory, file).replace(/\\/g, "/");
    const kind = text(root["type"]);
    if (kind !== "Environment" && !(rel.startsWith("environments/") && !kind)) continue;
    const name = text(root["name"]).trim() || rel.split("/").pop()!.replace(/\.ya?ml$/, "");
    const sources: Record<string, SourceOverride> = {};
    for (const [source, raw] of Object.entries((root["sources"] as Json) ?? {})) {
      const o = (raw && typeof raw === "object" ? raw : {}) as Json;
      const headers = strMap(o["headers"]);
      for (const [h, v] of Object.entries(headers)) {
        if (CREDENTIAL.test(h) && !v.includes("${")) {
          console.warn("[mateu]", `Environment ${rel} gives source '${source}' a literal '${h}' header: write \${secret.X} and set MATEU_SECRET_X on the server`);
        }
      }
      sources[source] = {
        baseUrl: (o["baseUrl"] as string) ?? undefined,
        url: (o["url"] as string) ?? undefined,
        headers,
        proxy: o["proxy"] === undefined || o["proxy"] === null ? undefined : o["proxy"] === true,
      };
    }
    out.set(name, sources);
  }
  return out;
}

export class RestSourceRegistry {
  private loaded?: RestSourceEntry[];
  private unread?: string;

  /** Why the sources cannot be known: a file that declares them cannot be read. */
  get problem(): string | undefined {
    this.catalog();
    return this.unread;
  }

  constructor(
    readonly directory: string | null,
    readonly environment: string | null = null,
    readonly code: RestSourceEntry[] = [],
  ) {}

  /** The merged catalogue (authored over code, the environment over both), loaded once. */
  catalog(): RestSourceEntry[] {
    if (!this.loaded) {
      const byName = new Map<string, RestSourceEntry>();
      for (const e of this.code) if (e.name) byName.set(e.name, e);
      for (const e of this.authored()) byName.set(e.name, e);
      let entries = [...byName.values()];
      const name = (this.environment ?? process.env["MATEU_ENVIRONMENT"] ?? "").trim();
      if (name) {
        const env = environments(this.directory).get(name);
        if (!env) console.warn("[mateu]", `Environment '${name}' is active but no environment file declares it — the REST sources stay as authored`);
        else entries = entries.map((e) => (env[e.name] ? overlayEntry(e, env[e.name]!) : e));
      }
      this.loaded = entries.map((e) => (stepsUp(e) ? { ...e, source: { ...e.source, proxy: true } } : e));
    }
    return this.loaded;
  }

  private authored(): RestSourceEntry[] {
    if (!this.directory) return [];
    const conventional = join(this.directory, "sources.yaml");
    const files = existsSync(conventional) ? [conventional] : [];
    for (const file of yamlFiles(this.directory)) {
      if (file === conventional) continue;
      const { data, problem, text } = readSpec(file, this.directory, { merge: true });
      if (problem && kindOfUnreadable(file, text) === "Sources") this.unread ??= problem;
      const head = data as Json | undefined;
      if (head && typeof head === "object" && head["type"] === "Sources") files.push(file);
    }
    const out: RestSourceEntry[] = [];
    const fileOf = new Map<string, string>();
    for (const file of files) {
      const { data: root, problem } = readSpec(file, this.directory, { merge: true });
      if (problem) this.unread ??= problem;
      const nodes = root && typeof root === "object" && !Array.isArray(root) ? (root as Json)["sources"] : root;
      if (!Array.isArray(nodes)) continue;
      for (const node of nodes) {
        const entry = entryOf(node);
        if (!entry) continue;
        if (fileOf.has(entry.name)) {
          throw new Error(`REST source '${entry.name}' is declared twice: in ${fileOf.get(entry.name)} and in ${file}. Source names are global — rename one or remove the duplicate.`);
        }
        fileOf.set(entry.name, file);
        out.push(entry);
      }
    }
    return out;
  }

  get(name: string | null | undefined): RestSourceEntry | undefined {
    if (!name || !name.trim()) return undefined;
    return this.catalog().find((e) => e.name === name.trim());
  }

  /** A by-reference descriptor filled in from the catalogue (what the surface declares wins). */
  resolve(declared: RestDataSource | undefined): RestDataSource | undefined {
    if (!declared || !(declared.ref ?? "").trim()) return declared;
    const entry = this.get(declared.ref);
    // the file that cannot be read may say more of it
    if (this.unread) declared = { ...declared, unreadable: this.unread };
    if (!entry) return declared;
    const stepUp = policyOf(entry);
    const src = entry.source;
    const pick = <T>(mine: T | undefined, theirs: T | undefined) => (mine === undefined || mine === null || (typeof mine === "string" && !mine.trim()) ? theirs : mine);
    return {
      ...declared,
      url: pick(declared.url, src.url),
      method: pick(declared.method, src.method),
      headers: declared.headers && Object.keys(declared.headers).length ? declared.headers : src.headers,
      body: pick(declared.body, src.body),
      itemsPath: pick(declared.itemsPath, src.itemsPath),
      valuePath: pick(declared.valuePath, src.valuePath),
      labelPath: pick(declared.labelPath, src.labelPath),
      proxy: Boolean(declared.proxy || src.proxy),
      sample: declared.sample !== undefined ? declared.sample : (entry.sample ?? src.sample),
      ...(stepUp && { stepUp }),
    };
  }

  /** The catalogue as wire entries (a proxied source's headers and body never reach the client). */
  wire(names?: Set<string>): Json[] {
    return this.catalog()
      .filter((e) => !names || names.has(e.name))
      .map((e) => ({
        name: e.name,
        source: forTheClient(e.source),
        fields: e.fields && Object.keys(e.fields).length ? e.fields : undefined,
        totalPath: e.totalPath,
        provenance: effectiveProvenance(e),
        description: e.description,
      }));
  }
}

/** The descriptor as the client may see it: no sample outside sample mode, no proxied secrets. */
export function forTheClient(s: RestDataSource): Json {
  const out: Json = {
    ref: s.ref || undefined,
    url: s.url || undefined,
    method: s.method || undefined,
    headers: s.headers && Object.keys(s.headers).length ? s.headers : undefined,
    body: s.body || undefined,
    itemsPath: s.itemsPath || undefined,
    valuePath: s.valuePath || undefined,
    labelPath: s.labelPath || undefined,
    proxy: s.proxy || undefined,
  };
  if (s.proxy) {
    delete out["headers"];
    delete out["body"];
  }
  return out;
}

/** The source names a response's components reference by `ref`, and whether it carries the app's catalogue. */
export function referencedSourceNames(increment: unknown): { refs: Set<string>; carries: boolean } {
  const refs = new Set<string>();
  let carries = false;
  const walk = (node: unknown, key?: string) => {
    if (Array.isArray(node)) return node.forEach((n) => walk(n));
    if (!node || typeof node !== "object") return;
    const n = node as Json;
    if (n["type"] === "App" && Array.isArray(n["restSources"]) && (n["restSources"] as unknown[]).length) carries = true;
    if (key && (key === "source" || key.endsWith("Source")) && typeof n["ref"] === "string" && n["ref"].trim()) refs.add(n["ref"].trim());
    for (const [k, v] of Object.entries(n)) if (typeof v === "object") walk(v, k);
  };
  walk(increment);
  return { refs, carries };
}
