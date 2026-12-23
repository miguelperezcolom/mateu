// The corpus normaliser — identical rules in the four runners (see conformance/README.md).
type J = unknown;

const VOLATILE = new Set(["id", "structureHash", "generatedAt", "serverSideType", "homeServerSideType"]);
export const MEANINGFUL_ZERO = new Set(["duration", "visible", "opened", "open", "searchable", "centered", "asideSticky", "debounceMillis"]);
const REFERENCE = /Reference: [A-Za-z0-9-]+/g;
// a page's seal (scopeSeals): a per-run secret and an expiry, so its value is masked on every side
export const SEAL_PLACEHOLDER = "<seal>";
const SEAL = /_seal=[^&"]+/g;

function isZero(v: J): boolean {
  return v === false || v === 0;
}

function isDefault(v: J): boolean {
  return (
    v === null ||
    v === undefined ||
    v === false ||
    v === 0 ||
    v === "" ||
    (Array.isArray(v) && v.length === 0) ||
    (typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length === 0)
  );
}

export function normalise(node: J, inActions = false): J {
  if (Array.isArray(node)) return node.map((v) => normalise(v, inActions));
  if (node && typeof node === "object") {
    const out: Record<string, J> = {};
    for (const key of Object.keys(node).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (VOLATILE.has(key) && !(key === "id" && inActions)) continue;
      // a token of this server's own: its tests say when a page carries one
      if (key === "_pageSeal") continue;
      if (key === "_seal" && typeof (node as Record<string, J>)[key] === "string") {
        out[key] = SEAL_PLACEHOLDER;
        continue;
      }
      const value = normalise((node as Record<string, J>)[key], key === "actions");
      if (isDefault(value) && !(MEANINGFUL_ZERO.has(key) && isZero(value))) continue;
      out[key] = value;
    }
    return out;
  }
  if (typeof node === "string" && REFERENCE.test(node)) {
    REFERENCE.lastIndex = 0;
    return node.replace(REFERENCE, "Reference: <ref>");
  }
  if (typeof node === "string" && node.includes("_seal=")) return node.replace(SEAL, "_seal=" + SEAL_PLACEHOLDER);
  return node;
}
