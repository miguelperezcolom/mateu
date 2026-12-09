// What an UNTRUSTED definition may not do (Java's UntrustedDefinition, Python's core/untrusted.py).
//
// A screen an agent authored — the chat's `render-screen`, a live push of kind `render` — is written
// by an LLM, which can be steered by the data it reads (prompt injection). Pairing an agent grants
// "drive my UI", never "run code in my signed-in tab". So a shell renders such a screen through
// `__preview__` with `_untrusted: true` and the increment that comes back has every script-capable
// construct taken out: event-handler / import / srcdoc attributes, unsafe urls, raw HTML and
// script-capable elements, RunJS rules and an action's `js`, AddContentTo… commands, triggers,
// restActions, a MicroFrontend's absolute baseUrl, inline sources (kept by `ref` only, fetched by
// GET), the answer's own restSources, images from elsewhere and styles that could fetch.
//
// Shared cases: conformance/untrusted/cases.json.

export const UNTRUSTED_KEY = "_untrusted";

const BLOCKED_ELEMENTS = new Set(["script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "base", "link", "meta", "template", "portal", "noscript"]);
const URL_ATTRIBUTES = new Set([
  "href",
  "src",
  "xlink:href",
  "action",
  "formaction",
  "background",
  "poster",
  "data",
  "cite",
  "ping",
  "srcset",
  "manifest",
  "codebase",
  "longdesc",
  "usemap",
  "icon",
]);
const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel"]);
const CODE_COMMANDS = new Set(["AddContentToHead", "AddContentToBody"]);
const LOADING_KEYS = new Set(["src", "srcset", "image", "avatar", "logo", "favicon", "tileurl", "poster", "background", "xlink:href"]);
const LOADING_CSS = ["url(", "image(", "image-set(", "cross-fade(", "src(", "\\"];
const SOURCE_REQUEST_KEYS = new Set(["url", "method", "headers", "body", "proxy"]);
const SCHEME = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

type J = Record<string, unknown>;

/** True when the `__preview__` parameters mark the definition as untrusted. */
export function untrustedRequested(parameters: unknown): boolean {
  if (!parameters || typeof parameters !== "object" || Array.isArray(parameters)) return false;
  const flag = (parameters as J)[UNTRUSTED_KEY];
  return flag === true || String(flag).toLowerCase() === "true";
}

function cleaned(value: string): string {
  const s = value.replace(/[\t\n\r]/g, "");
  let i = 0;
  while (i < s.length && s[i]! <= " ") i++;
  return s.slice(i);
}

function schemeOf(value: string): string | null {
  const m = SCHEME.exec(cleaned(value));
  return m ? m[1]!.toLowerCase() : null;
}

export function isScriptUrl(value: string): boolean {
  const s = schemeOf(value);
  return s === "javascript" || s === "vbscript";
}

function safeUrl(value: string): boolean {
  const s = schemeOf(value);
  return s === null || SAFE_SCHEMES.has(s);
}

function absoluteUrl(value: string): boolean {
  return schemeOf(value) !== null || cleaned(value).replace(/\\/g, "/").startsWith("//");
}

function isPlainObject(v: unknown): v is J {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function isCode(item: unknown): boolean {
  return isPlainObject(item) && (item["action"] === "RunJS" || (typeof item["type"] === "string" && CODE_COMMANDS.has(item["type"])) || isLoadingStyleRule(item));
}

/** A style that could fetch something. */
export function isLoadingStyle(value: string): boolean {
  const lower = value.toLowerCase();
  return LOADING_CSS.some((f) => lower.includes(f));
}

function isLoadingStyleRule(rule: J): boolean {
  const action = rule["action"];
  const setsStyle = action === "SetStyle" || (action === "SetAttributeValue" && rule["fieldAttribute"] === "style");
  if (!setsStyle) return false;
  const expression = rule["expression"];
  if (typeof expression === "string" && expression.trim()) return true;
  const value = rule["value"];
  return typeof value === "string" && isLoadingStyle(value);
}

function loadsFromElsewhere(key: string, value: string): boolean {
  if (key === "srcset") return value.includes(":") || value.includes("\\") || value.includes("//");
  const scheme = schemeOf(value);
  return scheme !== null ? scheme !== "data" : cleaned(value).replace(/\\/g, "/").startsWith("//");
}

function loadsSomething(key: string, value: string): boolean {
  const k = key.toLowerCase();
  return (LOADING_KEYS.has(k) && loadsFromElsewhere(k, value)) || (k.endsWith("style") && isLoadingStyle(value));
}

function isSourceKey(key: string): boolean {
  return key.length > "Source".length && key.endsWith("Source");
}

function source(value: J): J | undefined {
  const ref = value["ref"];
  if (typeof ref !== "string" || !ref.trim()) return undefined;
  const out: J = {};
  for (const [k, v] of Object.entries(value)) if (!SOURCE_REQUEST_KEYS.has(k)) out[k] = neutralize(v);
  out["method"] = "GET";
  return out;
}

function elementName(node: J): string {
  const raw = node["name"];
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

function element(node: J): J {
  const name = elementName(node);
  if (BLOCKED_ELEMENTS.has(name) || name.startsWith("mateu-")) return { ...node, name: "div", attributes: {}, on: {}, content: null, html: false };
  const out: J = { ...node, html: false };
  if (isPlainObject(node["attributes"])) {
    const attributes: J = {};
    for (const [key, value] of Object.entries(node["attributes"])) {
      const k = key.toLowerCase();
      if (k === "import" || k === "srcdoc" || k.startsWith("on")) continue;
      if (typeof value === "string" && (isScriptUrl(value) || (URL_ATTRIBUTES.has(k) && !safeUrl(value)))) continue;
      attributes[key] = value;
    }
    out["attributes"] = attributes;
  }
  return out;
}

/** The alias-expanded definition is larger than any page: not checkable (refused). */
export class TooLarge extends Error {}

const MAX_NODES = 100_000;

/**
 * Whether a definition (authored YAML loaded as data, or wire JSON) carries anything
 * {@link neutralize} would take out: `mateu_save_spec` refuses it — a saved spec is served through
 * the ordinary, TRUSTED render path. Throws {@link TooLarge} when YAML aliases expand past any
 * page's size.
 */
export function scriptCapable(value: unknown): boolean {
  const budget = { left: MAX_NODES };
  return capable(value, budget, new Set());
}

function capable(value: unknown, budget: { left: number }, path: Set<unknown>): boolean {
  if (--budget.left < 0) throw new TooLarge();
  if (typeof value === "string") return isScriptUrl(value);
  if (value && typeof value === "object") {
    if (path.has(value)) return false;
    path = new Set(path).add(value);
  }
  if (Array.isArray(value)) return value.some((item) => isCode(item) || capable(item, budget, path));
  if (!isPlainObject(value)) return false;
  if (value["type"] === "Element" && elementRunsCode(value)) return true;
  const base = value["baseUrl"];
  if (value["type"] === "MicroFrontend" && typeof base === "string" && foreignBase(base)) return true;
  const js = value["js"];
  if (typeof js === "string" && js.trim()) return true;
  return Object.values(value).some((v) => capable(v, budget, path));
}

function elementRunsCode(node: J): boolean {
  const name = elementName(node);
  if (BLOCKED_ELEMENTS.has(name) || name.startsWith("mateu-")) return true;
  const html = node["html"];
  if (html === true || (typeof html === "string" && html.trim().toLowerCase() === "true")) return true;
  const attributes = node["attributes"];
  if (isPlainObject(attributes)) {
    for (const [key, value] of Object.entries(attributes)) {
      const k = key.toLowerCase();
      if (k === "import" || k === "srcdoc" || k.startsWith("on")) return true;
      if (typeof value === "string" && (isScriptUrl(value) || (URL_ATTRIBUTES.has(k) && !safeUrl(value)))) return true;
    }
  }
  return false;
}

/** An absolute or network-path url, a backslash spelling of one included (`\\host`). */
function foreignBase(value: string): boolean {
  const c = cleaned(value);
  return absoluteUrl(value) || c.startsWith("\\") || c.startsWith("/\\");
}

/** A sanitised copy of any wire JSON (a fragment, a component, an increment). */
export function neutralize(value: unknown): unknown {
  if (typeof value === "string") return isScriptUrl(value) ? "" : value;
  if (Array.isArray(value)) return value.filter((v) => !isCode(v)).map(neutralize);
  if (!isPlainObject(value)) return value;
  let node = value;
  if (node["type"] === "Element") node = element(node);
  if (node["type"] === "MicroFrontend" && typeof node["baseUrl"] === "string" && absoluteUrl(node["baseUrl"])) node = { ...node, baseUrl: "" };
  const out: J = {};
  for (const [k, v] of Object.entries(node)) {
    if ((k === "js" && typeof v === "string") || k === "restAction" || k === "restSources") continue;
    if (isSourceKey(k) && isPlainObject(v)) {
      const kept = source(v);
      if (kept !== undefined) out[k] = kept;
      continue;
    }
    if (typeof v === "string" && loadsSomething(k, v)) {
      out[k] = "";
      continue;
    }
    // nothing runs without a click: an OnLoad/OnValueChange/AutoSave trigger fires by itself
    out[k] = k === "triggers" && Array.isArray(v) ? [] : neutralize(v);
  }
  return out;
}
