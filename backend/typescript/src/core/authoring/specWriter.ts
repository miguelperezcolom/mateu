// Writes an authored definition into the specs directory — the `mateu_save_spec` tool, only ever
// offered in development mode (Java's SpecWriter, Python's authoring/spec_writer.py). The path rule
// is normative: a relative `.yaml`/`.yml` path with no `..`, `.` or empty segment, no backslash, no
// drive letter, at most 255 characters, that stays inside the specs directory once symbolic links
// are followed.
import { existsSync, lstatSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { parse } from "yaml";
import { UserFacingException } from "../../uidl/messages.js";
import { scriptCapable, TooLarge } from "../untrusted.js";
import { quote } from "./validator.js";

const DRIVE = /^[A-Za-z]:/;

/** Whether `path` is acceptable before touching the disk. */
export function isAcceptable(path: string | null | undefined): boolean {
  if (path === null || path === undefined || !path.trim() || path.length > 255) return false;
  if (path.includes("\0") || path.includes("\\") || path.startsWith("/") || DRIVE.test(path)) return false;
  if (!(path.endsWith(".yaml") || path.endsWith(".yml"))) return false;
  return path.split("/").every((s) => s !== "" && s !== "." && s !== "..");
}

/** The message of a refused path (shown as written). */
export function refusal(path: string | null | undefined): string {
  return `Invalid path ${quote(path ?? "")}: give a relative .yaml or .yml path inside the specs directory (no "..", no absolute path).`;
}

const SAVABLE_KINDS = new Set(["component", "envelope", "partial", "components"]);
const CATALOGUE_NAMES = new Set(["sources", "routes", "actions", "types", "project"]);
const CATALOGUE_FOLDERS = new Set(["environments", "translations"]);
const REQUEST_KEYS = ["url", "baseUrl", "method", "headers", "body", "proxy"];

/** The message of a definition that would decide a request (shown as written). */
export const REQUEST_REFUSAL =
  "A definition saved by an agent may not reference a secret, proxy a request through the server or override the request of a catalogue source; declare those in sources.yaml by hand.";

/** The message of a definition that would run code in the browser (shown as written). */
export const SCRIPT_REFUSAL =
  "A definition saved by an agent may not run code in the browser: no event-handler, import or srcdoc attribute, no raw-HTML or script-capable element, no javascript: url, RunJS rule or action js, and no MicroFrontend loaded from another server.";

/** Whether `path` names a catalogue file (`sources.yaml`, `environments/…`…): an agent never writes those. */
export function isCatalogueFile(path: string | null | undefined): boolean {
  if (path === null || path === undefined) return false;
  const segments = path.split("/");
  if (segments.length > 1 && CATALOGUE_FOLDERS.has(segments[0]!)) return true;
  const name = segments[segments.length - 1]!;
  const stem = name.includes(".") ? name.slice(0, name.lastIndexOf(".")) : name;
  return CATALOGUE_NAMES.has(stem);
}

/** The message of a refused catalogue file (shown as written). */
export function catalogueRefusal(path: string | null | undefined): string {
  return `Refused path ${quote(path ?? "")}: catalogue files (sources, routes, actions, types, project, environments, translations) are written by hand.`;
}

/**
 * Why an agent may not save this definition, or null when it may: only pages, envelopes, partials
 * and business-component catalogues, and none that references a secret, marks a request
 * `proxy: true`, overrides the request of a source it names by `ref`, or would run code in the browser.
 */
export function agentRefusal(kind: string | null | undefined, text: string | null | undefined): string | null {
  if (kind !== null && kind !== undefined && !SAVABLE_KINDS.has(kind)) {
    return `Only a page, a partial or a business-component catalogue can be saved by an agent; a ${quote(kind)} definition is written by hand.`;
  }
  let tree: unknown;
  try {
    // aliases resolve to SHARED values (no copy), so an alias bomb is caught by the walk's budget
    tree = parse(text ?? "", { maxAliasCount: -1, uniqueKeys: false, version: "1.1" });
  } catch {
    return null; // not YAML: the validation report already says so
  }
  if (carriesARequest(tree, new Set())) return REQUEST_REFUSAL;
  try {
    return scriptCapable(tree) ? SCRIPT_REFUSAL : null;
  } catch (e) {
    if (e instanceof TooLarge || e instanceof RangeError) return SCRIPT_REFUSAL;
    throw e;
  }
}

// A ${secret.…} reference as the interpolator reads it: the expression is trimmed.
const SECRET_REFERENCE = /\$\{\s*secret\./;

function carriesARequest(node: unknown, seen: Set<unknown>): boolean {
  if (typeof node === "string") return SECRET_REFERENCE.test(node);
  if (node && typeof node === "object") {
    if (seen.has(node)) return false;
    seen.add(node);
  }
  if (Array.isArray(node)) return node.some((item) => carriesARequest(item, seen));
  if (node instanceof Map) node = Object.fromEntries(node);
  if (node && typeof node === "object") {
    const n = node as Record<string, unknown>;
    const proxy = n["proxy"];
    if (proxy === true || (typeof proxy === "string" && proxy.trim().toLowerCase() === "true")) return true;
    const ref = n["ref"];
    if (typeof ref === "string" && ref.trim() && REQUEST_KEYS.some((k) => k in n)) return true;
    if (Object.keys(n).some((k) => SECRET_REFERENCE.test(k))) return true;
    return Object.values(n).some((v) => carriesARequest(v, seen));
  }
  return false;
}

function inside(path: string, base: string): boolean {
  return path === base || path.startsWith(base.endsWith(sep) ? base : base + sep);
}

/**
 * Writes `text` at `path` under `root`, creating the folders it needs; the number of bytes written.
 * Throws a UserFacingException when the path is refused.
 */
export function writeSpec(root: string, path: string, text: string): number {
  if (!isAcceptable(path)) throw new UserFacingException(refusal(path));
  const base = resolve(root);
  const target = resolve(base, path);
  if (!inside(target, base)) throw new UserFacingException(refusal(path));
  const realBase = realpathSync(base);
  let existing = dirname(target);
  while (!existsSync(existing) && dirname(existing) !== existing) existing = dirname(existing);
  if (!inside(realpathSync(existing), realBase)) throw new UserFacingException(refusal(path));
  let isLink = false;
  try {
    isLink = lstatSync(target).isSymbolicLink();
  } catch {
    isLink = false;
  }
  if (isLink) {
    let real: string | undefined;
    try {
      real = realpathSync(target);
    } catch {
      real = undefined;
    }
    if (!real || !inside(real, realBase)) throw new UserFacingException(refusal(path));
  }
  mkdirSync(dirname(target), { recursive: true });
  const data = Buffer.from(text, "utf8");
  writeFileSync(target, data);
  return data.length;
}
