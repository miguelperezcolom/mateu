// The authoring contract a running app serves to agents — the generated schemas, the component
// catalogue derived from them and the agent guide (Java's AuthoringResources, Python's
// authoring/resources.py).
//
// The files are COPIES of backend/shared/uidl/{uidl-schema.json, specs-schema.json,
// uidl-catalog.json, authoring-guide.md} shipped in the package (`authoring/`), so the MCP
// implementations serve the same bytes; test/mcpAuthoring.test.ts pins each copy byte-equal to its
// source when the repository is present.
import { readFileSync } from "node:fs";
import type { Json } from "../../dtos/build.js";

/** One MCP resource: its URI, the file behind it and how it is described. */
export interface Resource {
  readonly uri: string;
  readonly file: string;
  readonly name: string;
  readonly description: string;
  readonly mimeType: string;
}

/** The resources, in the order `resources/list` answers them (the same everywhere). */
export const RESOURCES: readonly Resource[] = [
  {
    uri: "mateu://guide",
    file: "authoring-guide.md",
    name: "Authoring guide",
    description: "How to write Mateu YAML definitions with these tools: the workflow, a sample page and the rules that keep a definition valid.",
    mimeType: "text/markdown",
  },
  {
    uri: "mateu://catalog",
    file: "uidl-catalog.json",
    name: "Component catalogue",
    description: "Every component type with a one-line description and its main attributes (generated from the schema).",
    mimeType: "application/json",
  },
  {
    uri: "mateu://schema/specs",
    file: "specs-schema.json",
    name: "specs/ui schema",
    description:
      "JSON Schema of every file under specs/ui: pages, app shells, mounts, routes, sources, actions, translations, environments, field types and the project descriptor.",
    mimeType: "application/schema+json",
  },
  {
    uri: "mateu://schema/uidl",
    file: "uidl-schema.json",
    name: "Component schema",
    description: "JSON Schema of the component catalogue (UIDL).",
    mimeType: "application/schema+json",
  },
];

/** The folder of the packaged files (the package root's `authoring/`, from src or dist alike). */
export const RESOURCES_DIRECTORY = new URL("../../../authoring/", import.meta.url);

const texts = new Map<string, string>();
const parsed = new Map<string, unknown>();

/** The resource of `uri`, or undefined. */
export function byUri(uri: string | undefined | null): Resource | undefined {
  return RESOURCES.find((r) => r.uri === uri);
}

/** The text of a packaged file. */
export function resourceText(file: string): string {
  let text = texts.get(file);
  if (text === undefined) {
    text = readFileSync(new URL(file, RESOURCES_DIRECTORY), "utf8");
    texts.set(file, text);
  }
  return text;
}

function parsedFile(file: string): Json {
  let value = parsed.get(file);
  if (value === undefined) {
    value = JSON.parse(resourceText(file));
    parsed.set(file, value);
  }
  return value as Json;
}

/** The parsed `specs-schema.json` (shared; do not mutate). */
export function specsSchema(): Json {
  return parsedFile("specs-schema.json");
}

/** The parsed `uidl-catalog.json` (shared; do not mutate). */
export function catalog(): Json {
  return parsedFile("uidl-catalog.json");
}
