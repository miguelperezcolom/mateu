// Agent-operability plane — the Model Context Protocol projection + JSON-RPC dispatch, the
// TypeScript twin of Java's McpJsonRpc / McpProjection, .NET's Mateu.Core/Mcp and Python's
// core/mcp.py. All of them walk the SAME serialized wire, so they produce the same flat,
// agent-friendly screen. The tool and resource lists are pinned byte for byte by
// conformance/mcp/authoring.json (and push.json for the live UI push tools).
//
// Pure `Json → Json` apart from the `SyncFn` the HTTP layer supplies (which runs the SyncHandler
// with the caller's identity), so the projection and the protocol are testable without a server.
import type { Json } from "../dtos/build.js";
import { UserFacingException } from "../uidl/messages.js";
import { listComponents, schemaOf } from "./authoring/schemas.js";
import { agentRefusal, catalogueRefusal, isAcceptable, isCatalogueFile, refusal, writeSpec } from "./authoring/specWriter.js";
import { byUri, RESOURCES, resourceText } from "./authoring/resources.js";
import { mcpCall, PREVIEW_ACTION, VALIDATE_ACTION, VALIDATION_KEY, YAML_KEY } from "./authoring/service.js";
import { consoleLogger, describe, type Logger } from "./errors.js";

export const PROTOCOL_VERSION = "2024-11-05";
export const SERVER_NAME = "mateu-mcp";
export const SERVER_VERSION = "0.1.0";

/** Runs one sync request as the caller: `(route, actionId, componentState, parameters) → increment`. */
export type SyncFn = (route: string, actionId: string, componentState: Json | null, parameters: Json | null) => Promise<Json>;

/** The server root/empty route is encoded as `_empty`; treat it as `""`. */
export function normalizeMcpRoute(route: string | null | undefined): string {
  const r = (route ?? "").replace(/^\/+/, "");
  return r === "_empty" ? "" : r;
}

function deepVisit(node: unknown, fn: (n: Json) => void): void {
  if (Array.isArray(node)) {
    for (const v of node) deepVisit(v, fn);
  } else if (node && typeof node === "object") {
    fn(node as Json);
    for (const v of Object.values(node as Json)) deepVisit(v, fn);
  }
}

function mdType(node: Json): string | null {
  const md = node["metadata"];
  return md && typeof md === "object" && typeof (md as Json)["type"] === "string" ? ((md as Json)["type"] as string) : null;
}

const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const truthy = (v: unknown) => !!v && !(Array.isArray(v) && v.length === 0) && !(isObj(v) && Object.keys(v).length === 0);
const or = (...values: unknown[]) => values.find(truthy) ?? values[values.length - 1];

function commandData(commands: Json[], type: string): unknown {
  for (const c of commands) if (c["type"] === type) return c["data"];
  return null;
}

function rowsPageOf(fragments: Json[]): Json | null {
  for (const fragment of fragments) {
    const data = isObj(fragment) ? fragment["data"] : null;
    if (!isObj(data)) continue;
    for (const entry of Object.values(data)) {
      const page = isObj(entry) ? entry["page"] : null;
      if (isObj(page) && Array.isArray(page["content"])) return page;
    }
  }
  return null;
}

/** Project a serialized UIIncrement into a flat screen an agent can act on. */
export function projectIncrement(increment: Json | null | undefined): Json {
  const inc = increment ?? {};
  const commands = ((inc["commands"] as Json[]) ?? []).filter(isObj);
  const messages = ((inc["messages"] as Json[]) ?? []).filter(isObj);
  const fragments = ((inc["fragments"] as Json[]) ?? []).filter(isObj);
  let serverSide: Json | null = null;
  let page: Json | null = null;
  let crudl: Json | null = null;
  let state: Json | null = null;
  const fieldNodes: Json[] = [];
  const buttons = new Map<string, unknown>();
  const visit = (node: Json) => {
    if (node["type"] === "ServerSide" && serverSide === null) serverSide = node;
    const t = mdType(node);
    const md = (node["metadata"] as Json) ?? {};
    if (t === "FormField" && md["fieldId"]) fieldNodes.push(md);
    else if (t === "Page" && page === null) page = md;
    else if ((t === "Crud" || t === "Crudl") && crudl === null) crudl = md;
    else if (t === "Button" && md["actionId"]) {
      if (!buttons.has(md["actionId"] as string)) buttons.set(md["actionId"] as string, md["label"] ?? null);
    } else if (node["type"] === "Button" && node["actionId"]) {
      // a page toolbar / buttons entry is a bare button, not a component node
      if (!buttons.has(node["actionId"] as string)) buttons.set(node["actionId"] as string, node["label"] ?? null);
    }
  };
  for (const fragment of fragments) {
    if (state === null && isObj(fragment["state"])) state = fragment["state"];
    deepVisit("component" in fragment ? fragment["component"] : fragment, visit);
  }
  const ss = serverSide as Json | null;
  const pg = page as Json | null;
  const cr = crudl as Json | null;
  let values: Json = state ?? (ss && isObj(ss["initialData"]) ? (ss["initialData"] as Json) : {});
  if (!isObj(values)) values = {};

  const fields: Json[] = [];
  const seenField = new Set<string>();
  for (const md of fieldNodes) {
    const fid = md["fieldId"] as string;
    if (seenField.has(fid)) continue;
    seenField.add(fid);
    const f: Json = {
      id: fid,
      label: or(md["label"], fid),
      dataType: or(md["dataType"], "string"),
      stereotype: or(md["stereotype"], "regular"),
      required: !!md["required"],
      readOnly: !!md["readOnly"],
    };
    if (fid in values) f["value"] = values[fid];
    const opts = md["options"];
    if (Array.isArray(opts) && opts.length) {
      f["options"] = opts.map((o: Json) => ({ value: o["value"] ?? null, label: "label" in o ? o["label"] : String(o["value"] ?? "") }));
    }
    fields.push(f);
  }

  const actions: Json[] = [];
  const seenAction = new Set<string>();
  for (const a of ((ss?.["actions"] as Json[]) ?? []).filter(isObj)) {
    const aid = a["id"] as string;
    if (!aid || seenAction.has(aid)) continue;
    seenAction.add(aid);
    const action: Json = { id: aid, label: or(buttons.get(aid), aid) };
    if (a["shortcut"]) action["shortcut"] = a["shortcut"];
    if (a["confirmationRequired"]) action["confirmationRequired"] = true;
    if (a["href"]) action["href"] = a["href"];
    actions.push(action);
  }
  for (const [aid, label] of buttons) {
    if (!seenAction.has(aid)) {
      seenAction.add(aid);
      actions.push({ id: aid, label: or(label, aid) });
    }
  }

  let title = commandData(commands, "SetWindowTitle");
  if ((title === null || title === undefined) && pg) title = pg["pageTitle"] || pg["title"] || (pg["title"] ?? null);
  if ((title === null || title === undefined) && cr) title = cr["title"] ?? null;

  const screen: Json = {
    route: ss ? normalizeMcpRoute(ss["route"] as string) : null,
    serverSideType: ss ? (ss["serverSideType"] ?? null) : null,
    pageType: (ss ? ss["pageType"] : null) || (pg ? pg["pageType"] : null) || null,
    wireVersion: inc["wireVersion"] ?? null,
    title: title ?? null,
    subtitle: (pg ? pg["subtitle"] : null) || (cr ? cr["subtitle"] : null) || null,
    fields,
    actions,
    state: values,
  };

  if (cr) {
    const columns: Json[] = [];
    for (const c of (cr["columns"] as unknown[]) ?? []) {
      const md = isObj(c) ? ((c["metadata"] as Json) ?? c) : {};
      const cid = md["id"] || md["fieldId"] || null;
      const label = md["caption"] || md["label"] || null;
      if (cid || label) columns.push({ id: cid, label });
    }
    screen["listing"] = {
      title: cr["title"] ?? null,
      searchable: !!cr["searchable"],
      columns,
      filters: ((cr["filters"] as Json[]) ?? []).map((f) => ({ id: f["fieldId"] ?? null, label: "label" in f ? f["label"] : (f["fieldId"] ?? null), dataType: f["dataType"] ?? "string" })),
    };
  }
  const rowsPage = rowsPageOf(fragments);
  if (rowsPage) {
    const listing = (screen["listing"] as Json) ?? (screen["listing"] = {});
    listing["rows"] = (rowsPage["content"] as unknown[]).map((row) => (isObj(row) ? Object.fromEntries(Object.entries(row).filter(([k]) => k !== "_rowNumber")) : row));
    for (const key of ["totalElements", "pageNumber", "pageSize"]) if (key in rowsPage) listing[key] = rowsPage[key];
  }
  if (messages.length) {
    screen["messages"] = messages.map((m) => ({
      text: "text" in m ? m["text"] : (m["message"] ?? ""),
      type: m["variant"] || m["type"] || "info",
      ...(m["title"] ? { title: m["title"] } : {}),
    }));
  }
  const notable = commands.filter((c) => c["type"] && c["type"] !== "SetWindowTitle").map((c) => ({ type: c["type"], data: c["data"] ?? null }));
  if (notable.length) screen["commands"] = notable;
  return screen;
}

function isFolder(item: Json): boolean {
  return Array.isArray(item["submenus"]) && (item["submenus"] as unknown[]).length > 0;
}

function walkMenu(menu: unknown, out: Map<string, unknown>): void {
  if (!Array.isArray(menu)) return;
  for (const item of menu) {
    if (!isObj(item)) continue;
    const raw = "route" in item ? item["route"] : item["path"];
    // a folder (an entry holding submenus) is not a place to go
    if (typeof raw === "string" && raw && !isFolder(item)) {
      const r = normalizeMcpRoute(raw);
      if (!out.has(r)) out.set(r, item["caption"] || item["label"] || r || "Home");
    }
    walkMenu(item["submenus"], out);
    walkMenu(item["menu"], out);
  }
}

/** Navigable routes from the app menu on the root response → [{route, caption}]. */
export function listRoutesFrom(increment: Json | null | undefined): Json[] {
  const routes = new Map<string, unknown>();
  const collect = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const v of node) collect(v);
    } else if (isObj(node)) {
      const md = node["metadata"];
      if (isObj(md) && md["type"] === "App") walkMenu(md["menu"], routes);
      const route = node["route"];
      if (typeof route === "string" && route && !isFolder(node)) {
        const r = normalizeMcpRoute(route);
        if (!routes.has(r)) routes.set(r, node["caption"] || node["label"] || r || "Home");
      }
      for (const v of Object.values(node)) collect(v);
    }
  };
  for (const fragment of ((increment ?? {})["fragments"] as Json[]) ?? []) collect(isObj(fragment) && "component" in fragment ? fragment["component"] : fragment);
  if (!routes.has("")) routes.set("", "Home");
  return [...routes].map(([route, caption]) => ({ route, caption }));
}

/** A mistake of the CALLER (an unknown tool, a missing argument): shown to the agent as written. */
export class McpCallerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "McpCallerError";
  }
}

function objSchema(props: Json = {}, required?: string[]): Json {
  const schema: Json = { type: "object", properties: props, additionalProperties: false };
  if (required && required.length) schema["required"] = [...required];
  return schema;
}

function str(description?: string): Json {
  return description === undefined ? { type: "string" } : { type: "string", description };
}

function obj(description?: string): Json {
  return description === undefined ? { type: "object" } : { type: "object", description };
}

/** The tool list — identical in every backend and the sidecar; pinned by conformance/mcp/authoring.json. */
export const TOOLS: Json[] = [
  {
    name: "mateu_list_routes",
    description: "List the navigable routes of the Mateu app (derived from its menu). Returns [{route, caption}].",
    inputSchema: objSchema(),
  },
  {
    name: "mateu_describe_screen",
    description:
      "Load a screen by route and return a flat description an agent can act on: title, fields (id, label, dataType, required, value, options), actions (id, label), listing (if any), and the current state. Use route \"\" for the home screen.",
    inputSchema: objSchema({ route: str('route relative to the mount, "" = home') }, ["route"]),
  },
  {
    name: "mateu_run_action",
    description:
      "Run an action on a screen (an action id from mateu_describe_screen), optionally seeding field values via componentState. Returns the resulting screen projection (messages, navigation, new state).",
    inputSchema: objSchema({ route: str(), actionId: str(), componentState: obj("field id -> value; seeds/overrides form state") }, ["route", "actionId"]),
  },
  {
    name: "mateu_search",
    description: "Search a listing screen with free text (and optional filter values). Returns the listing.",
    inputSchema: objSchema({ route: str(), searchText: str(), filters: obj() }, ["route"]),
  },
  {
    name: "mateu_list_components",
    description:
      "List the component types a YAML definition can use, each with a one-line description and the names of its main attributes. Read mateu://guide first if you have not authored Mateu YAML before.",
    inputSchema: objSchema({ query: str("optional: only the types whose name or description contains it") }),
  },
  {
    name: "mateu_get_component_schema",
    description:
      "Return the JSON Schema of one component type: every key it accepts with its value type, plus every definition it references (enums, nested records). A #/$defs/Component reference means any component.",
    inputSchema: objSchema({ type: str("a component type (e.g. FormField) or any other schema definition") }, ["type"]),
  },
  {
    name: "mateu_validate_uidl",
    description:
      "Validate a YAML definition (a page, an app shell or any specs/ui file kind) without rendering it. Returns {valid, kind, errors, warnings}; each issue has a code, a message, a JSONPath and its line/column. Errors make the definition fail to load; warnings are ignored keys, undeclared actions and references that do not resolve.",
    inputSchema: objSchema({ yaml: str("the definition's YAML text") }, ["yaml"]),
  },
  {
    name: "mateu_preview_uidl",
    description:
      "Render a YAML page as the app would — layout only: no view model is bound and nothing is saved — and return {rendered, screen, validation}: the screen projection (title, fields, actions…) plus the validation report.",
    inputSchema: objSchema({ yaml: str("the page's YAML text"), route: str("optional: the route to render it under (its access rules apply)") }, ["yaml"]),
  },
];

const sessionArg = () => str("a session from mateu_list_sessions or mateu_pair_session");

/** The live UI push tools — after TOOLS, before DEV_TOOLS, only when push is on (push.json). */
export const PUSH_TOOLS: Json[] = [
  {
    name: "mateu_list_sessions",
    description:
      "List the live UI sessions (browser tabs, app windows) this caller may send UI to: its own (same signed-in user) and the ones paired to it with mateu_pair_session. Returns {sessions: [{session, user, route, renderer, connectedAt, connected, paired}]}.",
    inputSchema: objSchema(),
  },
  {
    name: "mateu_pair_session",
    description:
      'Pair a live UI session with this caller, using the one-time code the user sees after clicking "Connect AI" in the app. Returns the session; it can then be addressed by mateu_push_ui, mateu_navigate and mateu_dispatch_event. The code expires in minutes and works once.',
    inputSchema: objSchema({ code: str("the pairing code shown in the app, e.g. K7QF-4MZP") }, ["code"]),
  },
  {
    name: "mateu_push_ui",
    description:
      "Show a screen in a live UI session: validate the YAML page first (nothing is sent when it has errors), then render it in that tab, in the content area (default), a drawer or a dialog. Layout only: no view model is bound. Returns {delivered, session, target, validation} or {delivered: false, reason, validation}.",
    inputSchema: objSchema(
      {
        session: sessionArg(),
        yaml: str("the page's YAML text"),
        target: { type: "string", enum: ["content", "drawer", "dialog"], description: "where to show it (default content)" },
        title: str("optional: the drawer's or dialog's header"),
      },
      ["session", "yaml"],
    ),
  },
  {
    name: "mateu_navigate",
    description: "Navigate a live UI session to a route of the app, like a click on the menu entry carrying these fields. Returns {delivered, session}.",
    inputSchema: objSchema(
      {
        session: sessionArg(),
        route: str("the target route, e.g. /orders/42"),
        consumedRoute: str('optional: the route consumed by the app shell (usually "")'),
        actionId: str("optional: an action to run on arrival"),
        baseUrl: str("optional: the base URL of the target micro-frontend"),
        serverSideType: str("optional: the server-side type of the target UI"),
        uriPrefix: str('optional: the URI prefix (usually "")'),
      },
      ["session", "route"],
    ),
  },
  {
    name: "mateu_dispatch_event",
    description:
      "Dispatch a named UI event in a live UI session, for the components that subscribe to it (@SubscribeTo). The built-in events are reserved: use mateu_push_ui and mateu_navigate for them. Returns {delivered, session}.",
    inputSchema: objSchema({ session: sessionArg(), event: str("the event name, e.g. highlight-row"), detail: obj("optional: the event's detail") }, ["session", "event"]),
  },
  {
    name: "mateu_get_session_screen",
    description:
      "Read what the user sees in a live UI session, as that tab draws it: route, window title, page header, fields (id, label, type, value, required, readOnly, error, options), the actions the user can press (id, label, enabled), the rows of each listing's current page with its search, filters, sort, page and total, an open dialog or drawer (focus: overlay, in front of the page) and the last messages. Only what the screen shows; long values and lists are capped and named in truncated. Returns {session, screen}.",
    inputSchema: objSchema({ session: sessionArg() }, ["session"]),
  },
  {
    name: "mateu_set_session_fields",
    description:
      "Type values into fields of the screen in a live UI session (the dialog's or drawer's when one is open), exactly as the user editing them: validation, client rules and the unsaved-changes state follow. Only fields the screen shows as editable: any other refuses the whole call and nothing changes. Returns {session, screen} after the change.",
    inputSchema: objSchema({ session: sessionArg(), values: obj("field id -> value (a string, number, boolean, or a list for a multi-value field)") }, ["session", "values"]),
  },
  {
    name: "mateu_run_session_action",
    description:
      "Press an action the screen in a live UI session offers (an id from mateu_get_session_screen; a row action needs row), as the user clicking it: validation runs, and a confirmation the action asks for is shown to the user, who answers it. Returns {session, screen} once the screen settled.",
    inputSchema: objSchema(
      {
        session: sessionArg(),
        actionId: str("an action id from mateu_get_session_screen"),
        parameters: obj("optional: extra parameters of the action"),
        row: { type: "integer", description: "optional, for a row action: the 0-based index of the row in the listing's rows" },
        listing: str("optional, for a row action on a screen with several listings: the listing id"),
      },
      ["session", "actionId"],
    ),
  },
];

export const PUSH_TOOL_NAMES = new Set(PUSH_TOOLS.map((t) => t["name"] as string));

/** Appended in development mode only. */
export const DEV_TOOLS: Json[] = [
  {
    name: "mateu_save_spec",
    description:
      "Development mode only: validate a YAML definition and, when it has no errors, write it into the app's specs directory (path relative to it, e.g. customers.yaml or partials/address.yaml); live reload shows it in the open browsers. Paths outside the specs directory are refused.",
    inputSchema: objSchema({ path: str("relative to the specs directory, e.g. customers.yaml"), yaml: str("the definition's YAML text") }, ["path", "yaml"]),
  },
];

/** `tools/list`: TOOLS, then PUSH_TOOLS when push is on, then DEV_TOOLS in development mode. */
export function mcpTools(devMode: boolean, push = false): Json[] {
  return [...TOOLS, ...(push ? PUSH_TOOLS : []), ...(devMode ? DEV_TOOLS : [])];
}

/** The live UI push tools' handler (core/agentPush.ts), when push is on. */
export interface PushTools {
  call(name: string, args: Json, validate: (yaml: string) => Promise<Json>): Promise<Json>;
}

export interface McpOptions {
  /** Development mode: `mateu_save_spec` is listed and callable. */
  devMode?: boolean;
  /** The specs directory `mateu_save_spec` writes into (null = none). */
  specsDirectory?: string | null;
  /** Show the raw exception of a failed tool call (MATEU_ERRORS_DETAILED). */
  detailed?: boolean;
  /** The live UI push tools for this caller (undefined = push off). */
  push?: PushTools;
  logger?: Logger;
}

function argument(args: Json, name: string): string {
  const value = args[name];
  if (typeof value !== "string") throw new McpCallerError(`Missing argument "${name}".`);
  return value;
}

function textArg(args: Json, name: string): string {
  const value = args[name];
  if (value === null || value === undefined || typeof value === "object") return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** The app's `__validate__` answer for `yaml` (the caller's identity and the route's rules apply). */
export async function validation(route: string, yaml: string, syncFn: SyncFn): Promise<Json> {
  const inc = (await syncFn(route, VALIDATE_ACTION, null, { [YAML_KEY]: yaml ?? "" })) ?? {};
  const report = ((inc["appData"] as Json) ?? {})[VALIDATION_KEY];
  if (!isObj(report)) {
    const messages = (inc["messages"] as Json[]) ?? [{}];
    throw new McpCallerError(((messages[0] ?? {})["text"] as string) || "validation failed");
  }
  return report;
}

async function preview(yaml: string, route: string, syncFn: SyncFn): Promise<Json> {
  const report = await validation(route, yaml, syncFn);
  const out: Json = {};
  if (!report["valid"]) {
    out["rendered"] = false;
    out["reason"] = "The definition has errors; fix them first.";
  } else if (report["kind"] !== "component" && report["kind"] !== "envelope") {
    out["rendered"] = false;
    out["reason"] = "Only a page (a component, or a layout: envelope) can be previewed.";
  } else {
    out["rendered"] = true;
    out["screen"] = projectIncrement(await syncFn(route, PREVIEW_ACTION, null, { [YAML_KEY]: yaml }));
  }
  out["validation"] = report;
  return out;
}

/** A value safe to log: control characters replaced, clipped to 200 characters. */
export function logSafe(value: unknown): string {
  // eslint-disable-next-line no-control-regex
  return String(value ?? "").replace(/[\x00-\x1f\x7f]/g, "?").slice(0, 200);
}

async function saveSpec(args: Json, syncFn: SyncFn, options: McpOptions): Promise<Json> {
  if (!options.devMode) throw new McpCallerError("Unknown tool: mateu_save_spec");
  const directory = options.specsDirectory;
  const { existsSync, statSync } = await import("node:fs");
  if (!directory || !existsSync(directory) || !statSync(directory).isDirectory()) throw new McpCallerError("No specs directory found (set MATEU_SPECS_DIR).");
  const path = argument(args, "path");
  const yaml = argument(args, "yaml");
  if (!isAcceptable(path)) throw new McpCallerError(refusal(path));
  if (isCatalogueFile(path)) throw new McpCallerError(catalogueRefusal(path));
  const report = await validation("", yaml, syncFn);
  const out: Json = {};
  const kind = report["kind"];
  const refused = agentRefusal(typeof kind === "string" ? kind : null, yaml);
  if (refused !== null) {
    (options.logger ?? consoleLogger).warn(`mateu_save_spec refused ${logSafe(path)}: ${refused}`);
    out["saved"] = false;
    out["reason"] = refused;
  } else if (!report["valid"]) {
    out["saved"] = false;
    out["reason"] = "The definition has errors; nothing was written.";
  } else {
    const written = writeSpec(directory, path, yaml);
    out["saved"] = true;
    out["path"] = path;
    out["bytes"] = written;
  }
  out["validation"] = report;
  return out;
}

/** Runs a tool. The runs inside are marked as an MCP tool call (`__validate__` answers those). */
export function dispatchTool(name: string, args: unknown, syncFn: SyncFn, options: McpOptions = {}): Promise<Json | Json[]> {
  return mcpCall(() => dispatch(name, isObj(args) ? args : {}, syncFn, options));
}

async function dispatch(name: string, args: Json, syncFn: SyncFn, options: McpOptions): Promise<Json | Json[]> {
  if (PUSH_TOOL_NAMES.has(name) && options.push) return options.push.call(name, args, (yaml) => validation("", yaml, syncFn));
  switch (name) {
    case "mateu_list_routes":
      return listRoutesFrom(await syncFn("", "", null, null));
    case "mateu_describe_screen":
      return projectIncrement(await syncFn(normalizeMcpRoute(textArg(args, "route")), "", null, null));
    case "mateu_run_action":
      return projectIncrement(await syncFn(normalizeMcpRoute(textArg(args, "route")), textArg(args, "actionId"), isObj(args["componentState"]) ? args["componentState"] : null, null));
    case "mateu_search": {
      const text = textArg(args, "searchText");
      const params = text ? { searchText: text } : {};
      // a listing reads its search text from the component state, like the filters
      const filters = args["filters"];
      const state: Json = isObj(filters) ? { ...filters } : {};
      if (text) state["searchText"] = text;
      return projectIncrement(await syncFn(normalizeMcpRoute(textArg(args, "route")), "search", Object.keys(state).length ? state : null, params));
    }
    case "mateu_list_components":
      return listComponents(textArg(args, "query"));
    case "mateu_get_component_schema":
      return schemaOf(argument(args, "type"));
    case "mateu_validate_uidl":
      return validation("", argument(args, "yaml"), syncFn);
    case "mateu_preview_uidl": {
      const yaml = argument(args, "yaml");
      return preview(yaml, normalizeMcpRoute(textArg(args, "route")), syncFn);
    }
    case "mateu_save_spec":
      return saveSpec(args, syncFn, options);
    default:
      throw new McpCallerError(`Unknown tool: ${name}`);
  }
}

/**
 * What a failed call tells the agent — the request path's error boundary: a mistake of the caller
 * (McpCallerError, a UserFacingException) is shown as written; anything else is the generic text
 * with a reference, logged at ERROR under it (the raw message only when detailed).
 */
export function errorText(error: unknown, tool = "", detailed?: boolean, logger?: Logger): string {
  if (error instanceof McpCallerError) return error.message;
  if (error instanceof UserFacingException) return error.message;
  return describe(error, `mcp:${tool}`, detailed, undefined, logger)["text"] as string;
}

function ok(id: unknown, result: Json): Json | null {
  if (id === null || id === undefined) return null;
  return { jsonrpc: "2.0", id, result };
}

function err(id: unknown, code: number, message: string): Json {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

/** Handles one JSON-RPC 2.0 message: the response, or null for a notification. */
export async function handleJsonRpc(message: unknown, syncFn: SyncFn, options: McpOptions = {}): Promise<Json | null> {
  if (!isObj(message)) return err(null, -32600, "Invalid Request");
  const id = message["id"];
  const notification = id === null || id === undefined;
  const method = typeof message["method"] === "string" ? (message["method"] as string) : "";
  const params = isObj(message["params"]) ? (message["params"] as Json) : {};
  try {
    switch (method) {
      case "initialize":
        return ok(id, { protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {}, resources: {} }, serverInfo: { name: SERVER_NAME, version: SERVER_VERSION } });
      case "notifications/initialized":
      case "initialized":
        return null;
      case "ping":
        return ok(id, {});
      case "tools/list":
        return ok(id, { tools: mcpTools(!!options.devMode, !!options.push) });
      case "resources/list":
        return ok(id, { resources: RESOURCES.map((r) => ({ uri: r.uri, name: r.name, description: r.description, mimeType: r.mimeType })) });
      case "resources/read": {
        const raw = params["uri"];
        if (raw === undefined || raw === null) return err(id, -32602, "Invalid params: uri is required");
        const uri = typeof raw === "string" ? raw : JSON.stringify(raw);
        const resource = byUri(uri);
        if (!resource) return err(id, -32002, `Resource not found: ${uri}`);
        return ok(id, { contents: [{ uri: resource.uri, mimeType: resource.mimeType, text: resourceText(resource.file) }] });
      }
      case "tools/call": {
        const name = params["name"];
        const data = await dispatchTool(typeof name === "string" ? name : "", params["arguments"] ?? {}, syncFn, options);
        return ok(id, { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });
      }
      default:
        if (notification) return null;
        return err(id, -32601, `Method not found: ${method}`);
    }
  } catch (e) {
    if (notification) return null;
    const tool = method === "tools/call" && typeof params["name"] === "string" ? (params["name"] as string) : "";
    const text = errorText(e, tool, options.detailed, options.logger);
    // MCP convention: a tool error is a result with isError, not a protocol error
    if (method === "tools/call") return ok(id, { isError: true, content: [{ type: "text", text: `Error: ${text}` }] });
    return err(id, -32603, text);
  }
}
