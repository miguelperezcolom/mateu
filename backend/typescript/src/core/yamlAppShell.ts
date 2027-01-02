// A `type: AppShell` DEFINITION — the data-authored counterpart of an `@app` class (Java's
// YamlAppLoader + the AppShell branch of AppMapper / AppMenuDtoBuilder, the ports' yaml_app_shell /
// YamlAppShell). The shell is bound to a route of the mount (typically its root) in routes.yaml and
// maps to the App wire: its menu (RouteLink, Menu groups, RuleLink, RemoteMenu, MenuSeparator), its
// home, its flows (`actions:` with `steps:`), header widgets, switches, header extras (context
// pickers, header actions, inbox, palette search), the E2 extras and `backLink: PARENT`.
import { LiveHeaderValues } from "../uidl/live.js";
import { client, stripUndefined, type ComponentDto, type Json } from "../dtos/build.js";
import type { AccessGate } from "../uidl/decorators.js";
import type { Mapper } from "./mapper/mapper.js";
import { densityWireName, humanize, humanizeConstant, pageWidthWireName } from "./naming.js";
import { RestProxy, restfetchError, ProxyError } from "./proxy.js";
import type { RestDataSource, RestSourceRegistry } from "./restSources.js";
import { increment, type Increment } from "./sync.js";
import { trimSlashes, trimTrailingSlashes } from "./paths.js";
import { colorSchemeWireValue } from "./colorSchemes.js";
import { flowCommands } from "./flowSteps.js";
import { forTheClient } from "./restSources.js";

const text = (v: unknown): string | undefined => (v === null || v === undefined ? undefined : String(v));
const blank = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** A source node of a shell: a bare string is a catalogue reference, an object an inline call. */
function sourceOf(raw: unknown): RestDataSource | undefined {
  if (typeof raw === "string" && raw.trim()) return { ref: raw.trim() };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Json;
  return {
    ref: text(r["ref"])?.trim(),
    url: text(r["url"]),
    method: text(r["method"]),
    headers: r["headers"] && typeof r["headers"] === "object" ? Object.fromEntries(Object.entries(r["headers"] as Json).map(([k, v]) => [k, String(v)])) : undefined,
    body: text(r["body"]),
    itemsPath: text(r["itemsPath"]),
    valuePath: text(r["valuePath"]),
    labelPath: text(r["labelPath"]),
    proxy: r["proxy"] === true,
    sample: r["sample"],
  };
}

function prepend(prefix: string, path: string): string {
  const head = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
  const tail = path.startsWith("/") ? path.slice(1) : path;
  return head + "/" + tail;
}

function withinMount(mount: string, path: string): string {
  if (!mount || mount === "/" || !path.startsWith(mount)) return path;
  if (path.length === mount.length) return "/";
  return path[mount.length] === "/" ? path.slice(mount.length) : path;
}

function relative(mount: string, prefix: string, path: string): string {
  const own = withinMount(mount, path);
  if (!prefix || prefix === "/") return prepend("", own);
  if (own.startsWith(prefix + "/")) return own;
  return prepend(prefix, own);
}

/** Java's AppMenuDtoBuilder.getPath for the authored kinds. */
function pathOf(mount: string, prefix: string, item: Json): string {
  const path = text(item["path"]);
  if (path === undefined) {
    const route = text(item["route"]);
    if (item["type"] === "RouteLink" && route && route.trim()) return relative(mount, prefix, route);
    return prepend(prefix, labelCamelCase(item["label"]));
  }
  if (item["type"] === "RemoteMenu") return path.startsWith(prefix) ? path : prepend(prefix, path);
  return relative(mount, prefix, path);
}

/** The server's Humanizer.toCamelCase: where a menu entry with no route of its own points. */
function labelCamelCase(label: unknown): string {
  if (typeof label !== "string" || !label) return "";
  const words = label
    .replace(/\./g, " ")
    .replace(/(?<=[A-Z])(?=[A-Z][a-z])|(?<=[^A-Z])(?=[A-Z])|(?<=[A-Za-z])(?=[^A-Za-z])/g, " ")
    .toLowerCase()
    .replace(/ +/g, " ");
  if (words.length <= 1) return words;
  return words
    .split(" ")
    .map((w, i) => (i > 0 && w ? w[0]!.toUpperCase() + w.substring(1) : w))
    .join("");
}

/** Where a remote section's screens live: its own path (Java's AppMenuDtoBuilder.remoteRoutePrefix). */
function remoteRoutePrefix(path: string): string | undefined {
  const p = trimTrailingSlashes(path.trim());
  if (!p) return undefined;
  return p.startsWith("/") ? p : "/" + p;
}

export class YamlAppShell {
  constructor(
    readonly mapper: Mapper,
    readonly restSources: RestSourceRegistry | undefined,
    readonly mapNode: (node: unknown) => ComponentDto,
  ) {}

  menu(raw: unknown, mount: string, prefix: string): Json[] {
    const out: Json[] = [];
    for (const item of (Array.isArray(raw) ? raw : []) as Json[]) {
      if (!item || typeof item !== "object") continue;
      if (!this.mapper.authorized(item["access"] as AccessGate | undefined)) continue;
      const kind = item["type"];
      const path = pathOf(mount, prefix, item);
      const look = (item["presentation"] && typeof item["presentation"] === "object" ? item["presentation"] : {}) as Json;
      const remote = kind === "RemoteMenu";
      let label = text(item["label"]);
      const shellLabel = remote && !!(label && label.trim());
      const declaredPath = blank(item["path"]);
      if (remote && !shellLabel) {
        const source = declaredPath ?? path;
        const segment = source ? source.slice(source.lastIndexOf("/") + 1) : "";
        label = segment ? this.mapper.T(humanizeConstant(segment)) : undefined;
      } else if (label !== undefined) label = this.mapper.T(label);
      let submenus: Json[] = [];
      if (kind === "Menu") {
        const own = text(item["path"]);
        submenus = this.menu(item["submenu"] ?? item["submenus"], mount, own ? relative(mount, prefix, own) : prefix);
      }
      const rules =
        kind === "RuleLink"
          ? ((item["rules"] as Json[]) ?? [])
              .filter((r) => r && typeof r === "object")
              .map((r) =>
                stripUndefined({
                  filter: String(r["filter"] ?? ""),
                  action: String(r["action"] ?? "RunAction"),
                  fieldName: text(r["fieldName"]),
                  fieldAttribute: text(r["fieldAttribute"]),
                  value: r["value"],
                  expression: text(r["expression"]),
                  result: String(r["result"] ?? ""),
                  actionId: text(r["actionId"]),
                }),
              )
          : [];
      const description = text(item["description"]);
      out.push(
        stripUndefined({
          label: label ?? "",
          path,
          route: remote ? (text(item["route"]) ?? "") : mount + path,
          consumedRoute: remote ? (text(item["consumedRoute"]) ?? "") : mount,
          serverSideType: remote ? (text(item["serverSideType"]) ?? "") : "",
          uriPrefix: mount,
          visible: !item["hidden"],
          separator: kind === "MenuSeparator" || undefined,
          remote: remote || undefined,
          baseUrl: remote ? text(item["baseUrl"]) : undefined,
          explode: remote && item["explode"] === true ? true : undefined,
          routePrefix: remote ? remoteRoutePrefix(declaredPath ?? path) : undefined,
          shellLabel: shellLabel || undefined,
          submenus,
          rules,
          icon: text(item["icon"]) ?? text(look["icon"]),
          image: text(look["image"]),
          display: String(look["display"] ?? "").toLowerCase() === "cards" ? "cards" : undefined,
          description: description ? this.mapper.T(description) : undefined,
        }),
      );
    }
    return out;
  }

  private static firstRoute(menu: unknown): string | undefined {
    for (const item of (Array.isArray(menu) ? menu : []) as Json[]) {
      if (!item || typeof item !== "object") continue;
      if (item["type"] === "RouteLink") {
        const route = text(item["route"]) ?? text(item["path"]);
        if (route && route.trim()) return route;
      } else if (text(item["path"])) return String(item["path"]);
    }
    return undefined;
  }

  private variant(raw: unknown, items: Json[]): string {
    const value = raw === undefined || raw === null ? "" : String(raw).trim().toUpperCase();
    const declarable = ["MENU_ON_LEFT", "MENU_ON_TOP", "HAMBURGER_MENU", "TABS", "TILES", "MEDIATOR", "AUTO"];
    if (!value) return items.some((i) => i["remote"]) ? "MENU_ON_TOP" : "TABS";
    let v = value;
    if (!declarable.includes(v)) {
      console.warn("[mateu]", `Unknown AppVariant '${String(raw)}'; using AUTO`);
      v = "AUTO";
    }
    if (v !== "AUTO") return v;
    const subs = (i: Json) => ((i["submenus"] as Json[]) ?? []).length > 0;
    if (items.some(subs)) {
      if (items.some((i) => ((i["submenus"] as Json[]) ?? []).some(subs))) return "TILES";
      return items.length > 7 ? "HAMBURGER_MENU" : "MENU_ON_TOP";
    }
    return "TABS";
  }

  headerAction(a: Json, mount: string): Json {
    const route = text(a["route"]);
    const children = Array.isArray(a["children"]) ? (a["children"] as Json[]).filter((c) => c && typeof c === "object").map((c) => this.headerAction(c, mount)) : undefined;
    return stripUndefined({
      actionId: text(a["actionId"]),
      label: this.mapper.T(String(a["label"] ?? "")),
      icon: text(a["icon"]),
      route: route === undefined ? undefined : mount + prepend("", withinMount(mount, route)),
      children,
    });
  }

  selector(s: Json): Json {
    const name = String(s["fieldName"] ?? "");
    const label = text(s["label"]);
    const source = sourceOf(s["optionsSource"]);
    return stripUndefined({
      fieldName: name,
      label: label ? this.mapper.T(label) : humanize(name),
      options: ((s["options"] as Json[]) ?? [])
        .filter((o) => o && typeof o === "object")
        .map((o) => ({ value: String(o["value"]), label: this.mapper.T(String(o["label"] ?? o["value"])) })),
      optionsSource: source ? forTheClient(source) : undefined,
      defaultValue: s["defaultValue"] ?? undefined,
    });
  }

  shortcuts(raw: unknown, mount: string): Json[] {
    const out: Json[] = [];
    for (const s of (Array.isArray(raw) ? raw : []) as Json[]) {
      if (!s || typeof s !== "object") continue;
      const key = blank(s["key"]);
      const route = blank(s["route"]);
      const actionId = blank(s["actionId"]);
      const code = blank(s["code"]);
      let label = blank(s["label"]);
      if ((!key && !code) || (!route && !actionId)) continue;
      let absolute: string | undefined;
      if (route) absolute = mount && (route === mount || route.startsWith(mount + "/")) ? route : prepend(mount, route);
      if (!label) {
        if (route) {
          const path = trimTrailingSlashes(route);
          const segment = path.slice(path.lastIndexOf("/") + 1);
          label = segment ? humanizeConstant(segment.replace(/-/g, " ")) : "Home";
        } else label = humanizeConstant(actionId ?? "");
      }
      out.push(stripUndefined({ key: key?.toLowerCase(), label, route: absolute, actionId, code }));
    }
    return out;
  }

  idleSession(n: Json, mount: string): Json | undefined {
    const minutes = Number(n["idleTimeoutMinutes"] ?? 0);
    if (!(minutes > 0)) return undefined;
    const timeout = minutes * 60;
    const warning = Math.max(5, Math.min(Number(n["idleWarningSeconds"] ?? 60) || 60, timeout));
    const signOut = blank(n["idleSignOutUrl"]) ?? (mount || "/");
    return { timeoutSeconds: timeout, warningSeconds: warning, signOutUrl: signOut, keepAliveActionId: "_keep-alive" };
  }

  /** The shell's flows: `actions:` with `steps:` lowered to the commands the browser runs. */
  private actions(raw: unknown): Json[] {
    const out: Json[] = [];
    for (const a of (Array.isArray(raw) ? raw : []) as Json[]) {
      const id = a && typeof a === "object" ? blank(a["id"]) : undefined;
      if (!id) continue;
      const commands = flowCommands((a["steps"] as Json[]) ?? [], lowerStep);
      out.push(stripUndefined({ id, validationRequired: false, commands: commands.length ? commands : undefined }));
    }
    return out;
  }

  /** The shell as the App wire component; `homeRoute` aims it at a deep-linked route instead of its home. */
  component(n: Json, mountPath: string, mountHome?: string, homeRoute?: string): ComponentDto {
    const mount = mountPath === "" || mountPath === "/" ? "" : "/" + trimSlashes(mountPath);
    const items = this.menu(n["menu"], mount, "");
    const ai = (n["ai"] && typeof n["ai"] === "object" ? n["ai"] : {}) as Json;
    const notifications = n["notifications"] && typeof n["notifications"] === "object" ? (n["notifications"] as Json) : undefined;
    const search = n["globalSearch"] && typeof n["globalSearch"] === "object" ? (n["globalSearch"] as Json) : undefined;
    const selectors = ((n["contextSelectors"] as Json[]) ?? []).filter((s) => s && typeof s === "object").map((s) => this.selector(s));
    const headerActions = ((n["headerActions"] as Json[]) ?? []).filter((a) => a && typeof a === "object").map((a) => this.headerAction(a, mount));
    const chromeless = n["chromeless"] === true;
    const commandCenter = n["commandCenter"] === true || chromeless;
    const sseUrl = text(ai["sse"]);
    const home = homeRoute || text(n["homeRoute"]) || (mountHome && mountHome.trim() ? mountHome.trim() : undefined) || YamlAppShell.firstRoute(n["menu"]) || "_no_home_route";
    const wire = (s: unknown) => {
      const src = sourceOf(s);
      return src ? forTheClient(src) : undefined;
    };
    const caps = new Set<string>();
    if (sseUrl && sseUrl.trim()) caps.add("sse");
    if (commandCenter) caps.add("command-center");
    if (search) caps.add("global-search");
    if (notifications) caps.add("notifications");
    if (this.restSources?.catalog().length) caps.add("rest-sources");
    if (selectors.length) caps.add("context-selectors");
    if (headerActions.length) caps.add("header-actions");
    const headerValues = ((n["headerValues"] as Json[]) ?? [])
      .filter((v) => v && typeof v === "object" && v["id"])
      .map((v) => stripUndefined({ id: String(v["id"]), label: blank(v["label"]), value: text(v["value"]) }));
    // a live app shows the last PUBLISHED value of each declared id (AppShellExtrasMapper.headerValues)
    if (n["liveUpdates"] === true) {
      const published = LiveHeaderValues.current();
      for (const v of headerValues) if (Object.hasOwn(published, v["id"] as string)) v["value"] = published[v["id"] as string];
    }
    const metadata = stripUndefined({
      type: "App",
      title: this.mapper.T(text(n["title"]) ?? ""),
      subtitle: n["subtitle"] !== undefined && n["subtitle"] !== null ? this.mapper.T(String(n["subtitle"])) : undefined,
      variant: this.variant(n["variant"], items),
      layout: text(n["layout"]) ?? "SINGLE_SLOT",
      menu: items,
      route: text(n["route"]),
      rootRoute: mount,
      totalMenuOptions: totalMenuOptions(items),
      homeRoute: home,
      homeConsumedRoute: mount,
      homeBaseUrl: "",
      logo: text(n["logo"]),
      favicon: text(n["favicon"]),
      drawerClosed: n["drawerClosed"] === true || undefined,
      noBreadcrumbs: backLinkParent(n) || undefined,
      style: text(n["style"]),
      cssClasses: text(n["cssClasses"]),
      accentColor: blank(n["accentColor"]),
      pageWidth: pageWidthWireName(n["pageWidth"]),
      // app-wide density (`COMPACT`/`compact`, else the ordinary one) + the user's switch (3.0.23)
      density: densityWireName(n["density"]),
      densityToggle: n["densityToggle"] === true || undefined,
      sseUrl,
      mcpUrl: text(ai["mcp"]),
      uploadUrl: text(ai["upload"]),
      followLabel: blank(ai["followLabel"]),
      followingLabel: blank(ai["followingLabel"]),
      conversationsUrl: blank(ai["conversations"]),
      themeToggle: n["themeToggle"] === true || undefined,
      defaultColorScheme: colorSchemeWireValue(n["defaultColorScheme"]),
      commandCenterEnabled: commandCenter || undefined,
      chromeless: chromeless || undefined,
      agentPush: this.mapper.agentPushEnabled || undefined,
      accessKeys: n["accessKeys"] === true || undefined,
      webMcp: n["webMcp"] === true || undefined,
      mobileQr: n["mobileQr"] === true || undefined,
      contextSelectors: selectors,
      contextActions: headerActions,
      notificationsEnabled: notifications ? true : undefined,
      savedViewsOnServer: this.mapper.savedViewsOnServer() || undefined,
      notificationsSource: notifications ? wire(notifications["source"]) : undefined,
      notificationsReadSource: notifications ? wire(notifications["markRead"]) : undefined,
      globalSearchEnabled: search ? true : undefined,
      globalSearchSource: search ? wire(search["source"]) : undefined,
      actions: this.actions(n["actions"]),
      restSources: this.restSources?.wire(),
      shortcuts: this.shortcuts(n["shortcuts"], mount),
      headerValues,
      liveUpdates: n["liveUpdates"] === true || undefined,
      presence: n["presence"] === true || undefined,
      idleSession: this.idleSession(n, mount),
      requiredCapabilities: [...caps].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    });
    const children = ((n["widgets"] as unknown[]) ?? []).filter((w) => w && typeof w === "object").map((w) => ({ ...this.mapNode(w), slot: "widgets" }));
    return client(metadata, { id: "ux_main_app", children, style: text(n["style"]), cssClasses: text(n["cssClasses"]) });
  }
}

function totalMenuOptions(items: Json[]): number {
  return items.reduce((a, i) => a + 1 + totalMenuOptions((i["submenus"] as Json[]) ?? []), 0);
}

/** Whether the shell declares `backLink: PARENT` (the exact enum name). */
export function backLinkParent(n: Json): boolean {
  return String(n["backLink"] ?? "").trim() === "PARENT";
}

/** One declared flow step → the command it lowers to (Java's Step.toCommand); unknown → nothing. */
export function lowerStep(step: Json): Json | undefined {
  const command = (type: string, data: unknown) => ({ type, data });
  const event = (name: unknown, detail: unknown) => stripUndefined({ eventName: name, detail: detail ?? undefined });
  switch (step?.["type"]) {
    case "Navigate":
      return command("NavigateTo", step["route"] ?? null);
    case "Emit":
      return command("DispatchEvent", event(step["event"], step["payload"]));
    case "CloseOverlay":
      return command("CloseModal", step["event"] ? event(step["event"], null) : null);
    case "RunAction":
      return command("RunAction", { actionId: step["actionId"] });
    case "MarkClean":
      return command("MarkAsClean", null);
    case "MarkDirty":
      return command("MarkAsDirty", null);
    default:
      return undefined;
  }
}

/** The roles a data-authored shell's sources fill (Java's AppShellSources). */
export function declaredShellSource(n: Json, role: string, field = ""): RestDataSource | undefined {
  const part = (key: string, sub: string) => {
    const holder = n[key];
    return holder && typeof holder === "object" ? sourceOf((holder as Json)[sub]) : undefined;
  };
  if (role === "notifications") return part("notifications", "source");
  if (role === "notificationsRead") return part("notifications", "markRead");
  if (role === "globalSearch") return part("globalSearch", "source");
  if (role === "contextOptions") {
    for (const s of (n["contextSelectors"] as Json[]) ?? []) {
      if (s && typeof s === "object" && String(s["fieldName"] ?? "") === field) {
        const found = sourceOf(s["optionsSource"]);
        if (found) return found;
      }
    }
  }
  return undefined;
}

/**
 * `_appsource`: a PROXIED source the mount's shell declares, by role (`_appSource`) and, for a
 * picker, field (`_field`), resolved against the server's catalogue and never taken from the
 * request — so it cannot be turned into an open proxy. A direct source is the browser's (403); a
 * role the shell does not fill answers a 404 `_restfetchError` (Java's RestProxyCalls.appSourceCall).
 */
export async function appSourceAnswer(shell: Json | undefined, params: Json, restSources: RestSourceRegistry | undefined, proxy: RestProxy, forbidden: (m: string) => Error): Promise<Increment> {
  const declared = shell ? declaredShellSource(shell, String(params["_appSource"] ?? ""), String(params["_field"] ?? "")) : undefined;
  if (!declared) return increment({ appData: { _restfetchError: { status: 404, message: "The app shell declares no such source" } } });
  const source = restSources?.resolve(declared) ?? declared;
  if (!source.proxy && source.url) throw forbidden("_appsource: the shell's source is not a proxied source (proxy: true)");
  const state = Object.fromEntries(Object.entries(params).filter(([k]) => !k.startsWith("_")));
  try {
    return increment({ appData: { _restfetch: await proxy.fetch(source, state) } });
  } catch (e) {
    if (e instanceof ProxyError) return restfetchError(e);
    throw e;
  }
}
