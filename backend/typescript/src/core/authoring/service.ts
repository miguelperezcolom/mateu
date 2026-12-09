// The validator over THIS app (Java's UidlValidationService, Python's authoring/service.py): the
// semantic checks resolve against its source, component and field type catalogues and its
// partials, and a definition the structural pass finds no error in is also handed to the real YAML
// mapper — so "valid" never means "and then the page answers Not found". Behind the reserved
// `__validate__` action, which the MCP endpoint and the sidecar both call. Also `__preview__`: a
// YAML page rendered from text (layout only, no view model), the render target of the visual
// editor, the chat's render-screen and a live push.
import { AsyncLocalStorage } from "node:async_hooks";
import { parse } from "yaml";
import type { Json } from "../../dtos/build.js";
import { MateuForbiddenException } from "../../uidl/messages.js";
import type { AccessGate } from "../../uidl/decorators.js";
import type { Mapper } from "../mapper/mapper.js";
import type { RunActionRq } from "../request.js";
import type { RestSourceRegistry } from "../restSources.js";
import { increment, type Increment, type SyncHandler } from "../sync.js";
import { neutralize, untrustedRequested } from "../untrusted.js";
import { mapYamlNode, type YamlSpecs } from "../yaml.js";
import { specsSchema } from "./resources.js";
import { MAX_YAML_BYTES, UidlValidator, type ValidationContext, type ValidationReport } from "./validator.js";

/** The reserved sync actions the authoring tools are built on (Java's RunActionUseCase). */
export const VALIDATE_ACTION = "__validate__";
export const PREVIEW_ACTION = "__preview__";
export const YAML_KEY = "_yaml";
export const VALIDATION_KEY = "_validation";

/** Kinds the YAML mapper turns into a component tree (the ones a load failure can hit). */
const LOADED_KINDS = new Set(["component", "envelope"]);

const inMcpCall = new AsyncLocalStorage<boolean>();

/** Runs `fn` marked as an MCP tool call (`__validate__` answers those). */
export function mcpCall<T>(fn: () => T): T {
  return inMcpCall.run(true, fn);
}

function truthy(value: string | undefined): boolean {
  return ["1", "true", "yes", "on"].includes((value ?? "").trim().toLowerCase());
}

/** Whether development mode is on (MATEU_DEV=true): the dev-only authoring tool is offered then. */
export function authoringDevMode(): boolean {
  return truthy(process.env["MATEU_DEV"]);
}

/**
 * Whether `__validate__` answers this run: it hands its caller a validator over the app's own
 * catalogues, so it answers only an MCP tool call, an app that exposes its authoring plane (the
 * MCP endpoint is on: the sidecar's authoring tools call it over the sync endpoint), or dev mode.
 */
export function validationServed(authoringOpen: boolean): boolean {
  return inMcpCall.getStore() === true || authoringOpen || authoringDevMode() || truthy(process.env["MATEU_MCP_ENABLED"]);
}

/** What the authoring plane reads off the app. */
export interface AuthoringCatalogues {
  specs?: YamlSpecs;
  restSources?: RestSourceRegistry;
}

/** The names the app's catalogues resolve; a catalogue it lacks is "unknown here". */
export function validationContextOf(app: AuthoringCatalogues): ValidationContext {
  const safe = (check: () => boolean) => {
    try {
      return check();
    } catch {
      return true; // a catalogue that cannot be read is not the author's mistake
    }
  };
  const specs = app.specs;
  const sources = app.restSources;
  return {
    source: sources ? (n) => safe(() => sources.get(n) !== undefined) : undefined,
    partial: specs?.directory ? (n) => safe(() => specs.hasPartial(n)) : undefined,
    component: specs?.directory ? (n) => safe(() => specs.hasComponent(n)) : undefined,
    action: undefined,
    fieldType: specs?.directory ? (n) => safe(() => specs.fieldTypes.has(n)) : undefined,
  };
}

/** Why a definition the schema accepts still cannot be drawn, or undefined when it can. */
export function loadProblem(mapper: Mapper, specs: YamlSpecs | undefined, text: string, authorized: (g: AccessGate | undefined) => boolean): string | undefined {
  let data: unknown;
  try {
    data = parse(text, { uniqueKeys: false });
  } catch (e) {
    return (e as Error).message.split("\n")[0];
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return "the definition is not a mapping";
  const node = ((data as Json)["layout"] ?? data) as Json;
  if (!node || typeof node !== "object" || Array.isArray(node)) return "the layout is not a mapping";
  try {
    mapYamlNode(mapper, specs ? specs.prepareLayout(node, authorized) : node);
    return undefined;
  } catch (e) {
    return (e as Error).message || String(e);
  }
}

/** The validation report of `text` ({valid, kind, errors, warnings}) for this app. */
export function validateUidl(handler: SyncHandler, text: string): ValidationReport {
  const app = handler.authoring;
  const report = new UidlValidator(specsSchema()).validate(text, validationContextOf(app));
  if (report.valid && report.kind !== null && LOADED_KINDS.has(report.kind)) {
    const problem = loadProblem(handler.mapper, app.specs, text, (g) => handler.mapper.authorized(g));
    if (problem !== undefined) {
      report.errors.push({ code: "load_failed", message: `The definition could not be loaded: ${problem}`, path: "$" });
      report.valid = false;
    }
  }
  return report;
}

/** `__validate__`: the report on `appData._validation` (renders nothing, changes nothing). */
export function validateResponse(handler: SyncHandler, rq: RunActionRq): Increment {
  if (!validationServed(handler.authoringOpen)) {
    throw new MateuForbiddenException("__validate__ is served only to MCP callers, or with the MCP endpoint enabled or in dev mode");
  }
  const raw = (rq.parameters ?? {})[YAML_KEY];
  const text = raw === undefined || raw === null ? "" : String(raw);
  return increment({ appData: { [VALIDATION_KEY]: validateUidl(handler, text) } });
}

/** `__preview__`: the YAML page under `_yaml` rendered (layout only), stripped when untrusted. */
export function previewResponse(handler: SyncHandler, rq: RunActionRq): Increment {
  const params = rq.parameters ?? {};
  const text = String(params[YAML_KEY] ?? "");
  const red = (t: string) => ({ type: "Text", text: t, style: "color: red;" });
  let tree: Json;
  if (Buffer.byteLength(text, "utf8") > MAX_YAML_BYTES) tree = red("The YAML is too large to preview");
  else {
    let problem: string | undefined;
    let node: Json | undefined;
    try {
      const data = parse(text, { uniqueKeys: false });
      const layout = data && typeof data === "object" && !Array.isArray(data) ? (((data as Json)["layout"] ?? data) as Json) : undefined;
      if (layout && typeof layout === "object" && !Array.isArray(layout) && typeof layout["type"] === "string") node = layout;
    } catch (e) {
      problem = (e as Error).message.split("\n")[0];
    }
    tree = node ?? red(problem ? `Invalid YAML — ${problem}` : "Invalid or empty YAML");
  }
  const authorized = (g: AccessGate | undefined) => handler.mapper.authorized(g);
  let component: Json;
  try {
    const specs = handler.authoring.specs;
    component = mapYamlNode(handler.mapper, specs ? specs.prepareLayout(tree, authorized) : tree);
  } catch (e) {
    component = mapYamlNode(handler.mapper, red(`Invalid YAML — ${(e as Error).message}`));
  }
  const answer = handler.fragmentResponse("Preview", component, rq);
  return untrustedRequested(params) ? (neutralize(answer) as Increment) : answer;
}
