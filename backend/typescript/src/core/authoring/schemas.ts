// The agent-sized views of the schema behind `mateu_list_components` and
// `mateu_get_component_schema` (Java's ComponentSchemas) — pinned by conformance/mcp/authoring.json.
import type { Json } from "../../dtos/build.js";
import { UserFacingException } from "../../uidl/messages.js";
import { catalog, specsSchema } from "./resources.js";
import { quote, suggest } from "./validator.js";

const REF_PREFIX = "#/$defs/";

/**
 * The catalogue's components whose type or description contains `query` (ignoring case; all of
 * them for a blank one): `{components: [{type, description, attributes: [name…]}], count}`.
 */
export function listComponents(query: string | null | undefined): Json {
  const needle = (query ?? "").trim().toLowerCase();
  const components: Json[] = [];
  for (const c of (catalog()["components"] as Json[]) ?? []) {
    const type = String(c["type"] ?? "");
    const description = String(c["description"] ?? "");
    if (needle && !type.toLowerCase().includes(needle) && !description.toLowerCase().includes(needle)) continue;
    components.push({ type, description, attributes: ((c["attributes"] as Json[]) ?? []).map((a) => String(a["name"] ?? "")) });
  }
  return { components, count: components.length };
}

/**
 * The `$def` of `type` with every definition it references, transitively — a polymorphic family (a
 * def with `oneOf`) is included but not walked into: `{type, schema, definitions}`, the definitions
 * sorted by name. Throws a UserFacingException when there is no such def.
 */
export function schemaOf(type: string): Json {
  const defs = (specsSchema()["$defs"] as Json) ?? {};
  const definition = Object.prototype.hasOwnProperty.call(defs, type) ? (defs[type] as Json) : undefined;
  if (definition === undefined) {
    const suggestion = suggest(type, Object.keys(defs));
    throw new UserFacingException(`Unknown type ${quote(type)}.` + (suggestion !== null ? ` Did you mean ${quote(suggestion)}?` : "") + " See mateu_list_components.");
  }
  const included = new Set<string>();
  const pending: string[] = [];
  if (!("oneOf" in definition)) refs(definition, pending);
  while (pending.length) {
    const name = pending.shift()!;
    if (name === type || included.has(name)) continue;
    included.add(name);
    const referenced = (defs[name] as Json) ?? {};
    if (!("oneOf" in referenced)) refs(referenced, pending);
  }
  const definitions: Json = {};
  for (const name of [...included].sort(ordinal)) definitions[name] = defs[name] ?? null;
  return { type, schema: definition, definitions };
}

function ordinal(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function refs(node: unknown, into: string[]): void {
  if (Array.isArray(node)) {
    for (const child of node) refs(child, into);
  } else if (node && typeof node === "object") {
    const ref = (node as Json)["$ref"];
    if (typeof ref === "string" && ref.startsWith(REF_PREFIX)) into.push(ref.slice(REF_PREFIX.length));
    for (const child of Object.values(node as Json)) refs(child, into);
  }
}
