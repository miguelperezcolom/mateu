// App shells: an `@app` class (menu from `@menuItem` methods) or an AppSupplier (the shell built in
// code) → the App component (Java's AppMapper, the ports' map_app / render_app).
import { client, meta, stripUndefined, type ComponentDto, type Json } from "../dtos/build.js";
import { YamlAppShell } from "./yamlAppShell.js";
import type { AccessGate, AppOptions, MenuItemOptions } from "../uidl/decorators.js";
import { classMarker, ownMarker } from "../uidl/meta.js";
import type { AppHeaderAction, AppShell, MenuEntry, RemoteMenu } from "../uidl/app.js";
import type { Mapper } from "./mapper/mapper.js";
import { densityWireName, humanize, humanizeConstant, pageWidthWireName } from "./naming.js";
import { enumMembers, methodsWith, viewFields, type EnumLike } from "./reflection.js";
import { normalizeRoute, typeName, type MateuRegistry } from "./registry.js";
import { currentRequest, type RunActionRq } from "./request.js";
import { increment, type Increment, type SyncHandler } from "./sync.js";
import { trimSlashes, trimTrailingSlashes } from "./paths.js";
import { colorSchemeWireValue } from "./colorSchemes.js";
import { chainLinks, defaultChildPath, tabLabel, visibleChildrenOf } from "./routedTabs.js";

export function isApp(cls: Function | undefined): boolean {
  return !!cls && ownMarker(cls, "app") !== undefined;
}

export function appOptions(cls: Function): AppOptions {
  return classMarker<AppOptions>(cls, "app") ?? {};
}

function prepend(prefix: string, path: string): string {
  const p = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
  const s = path.startsWith("/") ? path.slice(1) : path;
  return p + "/" + s;
}

function relative(mount: string, prefix: string, path: string): string {
  let own = path;
  if (mount && mount !== "/" && own.startsWith(mount)) {
    if (own.length === mount.length) own = "/";
    else if (own[mount.length] === "/") own = own.slice(mount.length);
  }
  if (!prefix || prefix === "/") return prepend("", own);
  if (own.startsWith(prefix + "/")) return own;
  return prepend(prefix, own);
}

function totalMenuOptions(items: Json[]): number {
  return items.reduce((a, i) => a + 1 + totalMenuOptions((i["submenus"] as Json[]) ?? []), 0);
}

function firstNavigableRoute(items: Json[]): string | undefined {
  for (const item of items) {
    if (item["separator"] || item["visible"] === false) continue;
    const subs = (item["submenus"] as Json[]) ?? [];
    if (subs.length) {
      const nested = firstNavigableRoute(subs);
      if (nested) return nested;
      continue;
    }
    if (item["remote"] || (item["rules"] as unknown[])?.length || !item["route"]) continue;
    return item["route"] as string;
  }
  return undefined;
}

export class AppMapper {
  constructor(
    readonly mapper: Mapper,
    readonly registry: MateuRegistry,
  ) {}

  private applyMountRouting(items: Json[], mount: string, appSsn: string, prefix = ""): Json[] {
    return items.map((item) => {
      const remote = item["remoteSpec"] as Json | undefined;
      // lowered by the SAME helper as a YAML shell's `type: RemoteMenu`
      if (remote) return this.yamlShell().menu([remote], mount, prefix)[0]!;
      if ((item["rules"] as unknown[])?.length) return item;
      if (!item["route"]) return { ...item, submenus: this.applyMountRouting((item["submenus"] as Json[]) ?? [], mount, appSsn, prefix) };
      const path = relative(mount, prefix, item["route"] as string);
      return {
        ...item,
        path,
        route: mount + path,
        consumedRoute: mount,
        uriPrefix: mount,
        serverSideType: appSsn,
        submenus: this.applyMountRouting((item["submenus"] as Json[]) ?? [], mount, appSsn, path),
      };
    });
  }

  private remoteEntry(spec: RemoteMenu, label: string | undefined, name: string): Json {
    if (!spec.baseUrl?.trim()) throw new Error(`the remote menu '${name || label}' needs a baseUrl`);
    const path = spec.path ?? (name ? "/" + name : undefined);
    if (!path && !label) throw new Error(`the remote menu at ${spec.baseUrl} needs a path or a label`);
    // (route "" so that the shell's own walks pass it by until it is lowered at its mount)
    return { remoteSpec: stripUndefined({ ...spec, type: "RemoteMenu", path, label: label || undefined }), route: "", submenus: [] };
  }

  private menuEntry(e: MenuEntry): Json {
    if (e.remote) return this.remoteEntry(e.remote, e.label, "");
    return stripUndefined({
      label: this.mapper.T(e.label),
      route: e.route ?? "",
      serverSideType: "",
      visible: true,
      display: e.display === "cards" ? "cards" : undefined,
      description: e.description ? this.mapper.T(e.description) : undefined,
      icon: e.icon || undefined,
      image: e.image || undefined,
      rules: e.rules,
      submenus: (e.submenus ?? []).map((s) => this.menuEntry(s)),
    });
  }

  private declaredMenu(cls: Function): Json[] {
    const items: Json[] = [];
    const folders = new Map<string, Json>();
    const folderOf = (path: string): Json => {
      const existing = folders.get(path);
      if (existing) return existing;
      const i = path.lastIndexOf("/");
      const parent = i >= 0 ? path.slice(0, i) : "";
      const name = i >= 0 ? path.slice(i + 1) : path;
      const look = (classMarker<Record<string, Json>>(cls, "menuGroups") ?? {})[path];
      const folder: Json = { label: this.mapper.T(name), route: "", serverSideType: "", visible: true, submenus: [] };
      if (look && String(look["display"] ?? "").toLowerCase() === "cards") folder["display"] = "cards";
      folders.set(path, folder);
      ((parent ? folderOf(parent)["submenus"] : items) as Json[]).push(folder);
      return folder;
    };
    for (const m of methodsWith(cls, "menuItem")) {
      if (!this.mapper.authorized(m.markers["eyesOnly"] as AccessGate)) continue;
      const o = (m.markers["menuItem"] ?? {}) as MenuItemOptions;
      if (o.view && !this.mapper.authorized(classMarker<AccessGate>(o.view, "eyesOnly"))) continue;
      if (o.remote) {
        const group = trimSlashes(o.group ?? "");
        ((group ? folderOf(group)["submenus"] : items) as Json[]).push(this.remoteEntry(o.remote, o.label, m.name));
        continue;
      }
      const route = o.view ? "/" + normalizeRoute(classMarker<string>(o.view, "ui")) : (o.route ?? "/" + m.name);
      const label = o.label ?? (o.view ? (classMarker<string>(o.view, "title") ?? humanize(m.name)) : humanize(m.name));
      const entry: Json = stripUndefined({
        label: this.mapper.T(label),
        route,
        serverSideType: o.view ? typeName(o.view) : "",
        consumedRoute: route,
        visible: true,
        description: o.description ? this.mapper.T(o.description) : undefined,
        icon: o.icon || undefined,
        image: o.image || undefined,
        submenus: [],
      });
      const group = trimSlashes((o.group ?? ""));
      if (!group) items.push(entry);
      else (folderOf(group)["submenus"] as Json[]).push(entry);
    }
    return items;
  }

  variantOf(cls: Function, items: Json[]): string {
    const explicit = appOptions(cls).variant;
    if (explicit && explicit !== "AUTO") return explicit;
    const subs = (i: Json) => ((i["submenus"] as Json[]) ?? []).length > 0;
    if (items.some(subs)) {
      if (items.some((i) => ((i["submenus"] as Json[]) ?? []).some(subs))) return "TILES";
      return items.length > 7 ? "HAMBURGER_MENU" : "MENU_ON_TOP";
    }
    return "TABS";
  }

  contextSelectors(cls: Function): Json[] {
    const out: Json[] = [];
    for (const m of this.mapper.offeredWith(cls, "appContext")) {
      const marker = m.markers["appContext"] as { label?: string; enum?: EnumLike; defaultValue?: string };
      const label = marker.label ? this.mapper.T(marker.label) : humanize(m.name);
      let options: Json[] = [];
      if (marker.enum) options = enumMembers(marker.enum).map((e) => ({ value: e.name, label: humanizeConstant(e.name) }));
      else {
        try {
          const items = (m.fn.call(new (cls as new () => object)()) as unknown[]) ?? [];
          options = items.map((o) => this.mapper.asOption(o));
        } catch {
          options = [];
        }
      }
      out.push(stripUndefined({ fieldName: m.name, label, options, defaultValue: marker.defaultValue || undefined }));
    }
    return out;
  }

  contextActions(instance: object): Json[] {
    const supplier = instance as { appActions?: () => AppHeaderAction[] };
    if (typeof supplier.appActions !== "function") return [];
    const map = (a: AppHeaderAction): Json =>
      stripUndefined({
        actionId: a.actionId ?? undefined,
        label: a.label,
        icon: a.icon,
        children: a.children ? a.children.map(map) : undefined,
        section: blankToUndefined(a.section),
        separatorBefore: a.separatorBefore || undefined,
        disabled: a.disabled || undefined,
        disabledReason: blankToUndefined(a.disabledReason),
        confirm: blankToUndefined(a.confirm),
        enabledWhen: blankToUndefined(a.enabledWhen),
        visibleWhen: blankToUndefined(a.visibleWhen),
      });
    return (supplier.appActions() ?? []).map(map);
  }

  /** The app's REST source catalogue (set by the handler). */
  restSources?: import("./restSources.js").RestSourceRegistry;

  mapApp(cls: Function): Json {
    const options = appOptions(cls);
    const instance = new (cls as new () => object)();
    const supplier = instance as { getApp?: () => AppShell; menu?: () => MenuEntry[] };
    const shell = typeof supplier.getApp === "function" ? supplier.getApp() : undefined;
    let items: Json[];
    if (shell) items = (shell.menu ?? []).map((e) => this.menuEntry(e));
    else if (typeof supplier.menu === "function" && !methodsWith(cls, "menuItem").some((m) => m.name === "menu")) items = supplier.menu().map((e) => this.menuEntry(e));
    else items = this.declaredMenu(cls);
    const variant = shell?.variant ? shell.variant : this.variantOf(cls, items);
    const mountRaw = normalizeRoute(classMarker<string>(cls, "ui"));
    const mount = mountRaw ? "/" + mountRaw : "";
    const appSsn = typeName(cls);
    items = this.applyMountRouting(items, mount, appSsn);
    const contextSelectors = this.contextSelectors(cls);
    const contextActions = this.contextActions(instance);
    const notificationsEnabled = typeof (instance as { notifications?: unknown }).notifications === "function" || Boolean(options.inbox);
    const globalSearchEnabled = typeof (instance as { globalSearch?: unknown }).globalSearch === "function";
    const commandCenterEnabled = Boolean(options.commandCenter || options.chromeless);
    const homeRoute = shell?.homeRoute ? shell.homeRoute : firstNavigableRoute(items) ?? "_no_home_route";
    const caps = new Set<string>();
    if (commandCenterEnabled) caps.add("command-center");
    if (globalSearchEnabled) caps.add("global-search");
    if (notificationsEnabled) caps.add("notifications");
    if (contextSelectors.length) caps.add("context-selectors");
    if (contextActions.length) caps.add("header-actions");
    // a code shell's own backLink draws the "← Parent" link too (AppMapper.backLinkParent)
    const backLinkParent = (shell?.backLink ?? options.backLink ?? "").toUpperCase() === "PARENT";
    const md = meta("App", {
      title: this.mapper.T(shell?.title ? shell.title : (options.title ?? humanize(cls.name))),
      subtitle: shell?.subtitle,
      variant,
      menu: items,
      route: shell ? undefined : mount,
      rootRoute: mount,
      fabs: this.mapper.fabs(cls),
      totalMenuOptions: totalMenuOptions(items),
      homeRoute,
      homeConsumedRoute: mount,
      homeBaseUrl: "",
      homeServerSideType: appSsn,
      serverSideType: appSsn,
      contextSelectors,
      contextActions,
      notificationsEnabled: notificationsEnabled || undefined,
      savedViewsOnServer: this.mapper.savedViewsOnServer() || undefined,
      globalSearchEnabled: globalSearchEnabled || undefined,
      commandCenterEnabled: commandCenterEnabled || undefined,
      chromeless: options.chromeless || undefined,
      agentPush: this.mapper.agentPushEnabled || undefined,
      // OS notifications the app opts in to; remote push only when something sends them
      osNotifications: options.osNotifications || undefined,
      pushNotifications: (options.osNotifications && this.mapper.pushEnabled) || undefined,
      accessKeys: options.accessKeys || undefined,
      webMcp: options.webMcp || undefined,
      themeToggle: options.themeToggle || undefined,
      mobileQr: options.mobileQr || undefined,
      // the scheme the app opens in until the user flips the toggle (AppDto.defaultColorScheme)
      defaultColorScheme: colorSchemeWireValue(shell?.defaultColorScheme ?? options.defaultColorScheme),
      layout: options.layout ?? "SINGLE_SLOT",
      accentColor: options.accentColor,
      // the code shell's own page width wins over @app({ pageWidth }) (Java's AppMapper.getPageWidth)
      pageWidth: pageWidthWireName(shell?.pageWidth) ?? pageWidthWireName(options.pageWidth),
      // app-wide density + the user's switch: the code shell's own values win (AppMapper.getDensity, 3.0.23)
      density: densityWireName(shell?.density ?? options.density),
      densityToggle: (shell?.densityToggle ?? options.densityToggle) || undefined,
      askLabel: options.askLabel,
      askIcon: options.askIcon,
      logo: options.logo ?? classMarker<string>(cls, "logo"),
      favicon: options.favicon ?? classMarker<string>(cls, "favicon"),
      drawerClosed: options.drawerClosed || classMarker<boolean>(cls, "drawerClosed") || undefined,
      style: options.style ?? classMarker<string>(cls, "style"),
      cssClasses: options.cssClasses ?? classMarker<string>(cls, "cssClasses"),
      noBreadcrumbs: Boolean(options.noBreadcrumbs || classMarker(cls, "noBreadcrumbs") || backLinkParent) || undefined,
      locale: this.mapper.translations?.locale() ?? currentRequest().locale ?? undefined,
      requiredCapabilities: [...caps].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
      // the app's REST source catalogue: the browser resolves a surface's `ref` against it
      restSources: this.restSources?.wire(),
      // the app event stream (`_live-updates`), record presence and the idle warning (E2 patterns)
      liveUpdates: options.liveUpdates || undefined,
      presence: options.presence || undefined,
      idleSession: idleSessionOf(options, mount),
    });
    // @app({ liveUpdates, presence, idleTimeoutMinutes… }): the same lowering as a YAML shell
    if (options.liveUpdates) md["liveUpdates"] = true;
    if (options.presence) md["presence"] = true;
    const idle = this.yamlShell().idleSession(options as unknown as Json, mount);
    if (idle) md["idleSession"] = idle;
    if (shell) this.withCodeShell(md, shell, mount);
    const children = this.widgets(cls, instance, shell);
    return client(md, { id: "ux_main_app", children, style: (md["style"] as string) || undefined, cssClasses: (md["cssClasses"] as string) || undefined });
  }

  private yamlShell(): YamlAppShell {
    return new YamlAppShell(this.mapper, this.restSources, (n) => this.mapper.mapComponent(n as never));
  }

  /** Every member a code AppShell carries beyond title/menu/home, lowered through the SAME helpers
   *  as a YAML `type: AppShell`; a member the shell leaves undefined keeps what `@app` says
   *  (Java's AppMapper, the ports' _with_code_shell). */
  private withCodeShell(md: Json, shell: AppShell, mount: string): void {
    const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    const yaml = this.yamlShell();
    for (const name of ["homeBaseUrl", "homeServerSideType", "homeUriPrefix", "homeConsumedRoute", "logo", "favicon", "style", "cssClasses", "accentColor"] as const) {
      const v = text(shell[name]);
      if (v !== undefined) md[name] = v;
    }
    if (shell.layout !== undefined) md["layout"] = shell.layout.trim().toUpperCase() === "SPLIT" ? "SPLIT" : "SINGLE_SLOT";
    for (const name of ["drawerClosed", "themeToggle", "accessKeys", "mobileQr", "liveUpdates", "presence"] as const) {
      if (shell[name] !== undefined) md[name] = shell[name] ? true : undefined;
    }
    if (shell.chromeless !== undefined) md["chromeless"] = shell.chromeless || undefined;
    if (shell.commandCenter !== undefined || shell.chromeless !== undefined) md["commandCenterEnabled"] = Boolean(shell.commandCenter || shell.chromeless) || undefined;
    if (shell.ai) {
      md["sseUrl"] = text(shell.ai.sse);
      md["mcpUrl"] = text(shell.ai.mcp);
      md["uploadUrl"] = text(shell.ai.upload);
      md["followLabel"] = text(shell.ai.followLabel);
      md["followingLabel"] = text(shell.ai.followingLabel);
    }
    // the shell's own entries first, then the ones the app class adds
    const selectors = (shell.contextSelectors ?? []).filter((s) => text(s.fieldName)).map((s) => yaml.selector({ ...s, fieldName: s.fieldName.trim() } as unknown as Json));
    if (selectors.length) md["contextSelectors"] = [...selectors, ...((md["contextSelectors"] as Json[]) ?? [])];
    const actionNode = (a: AppHeaderAction): Json => ({ ...a, children: a.children?.map(actionNode) }) as unknown as Json;
    const actions = (shell.headerActions ?? []).map((a) => {
      const base = yaml.headerAction(actionNode(a), mount);
      return stripUndefined({
        ...base,
        section: blankToUndefined(a.section),
        separatorBefore: a.separatorBefore || undefined,
        disabled: a.disabled || undefined,
        disabledReason: blankToUndefined(a.disabledReason),
        confirm: blankToUndefined(a.confirm),
        enabledWhen: blankToUndefined(a.enabledWhen),
        visibleWhen: blankToUndefined(a.visibleWhen),
      });
    });
    if (actions.length) md["contextActions"] = [...actions, ...((md["contextActions"] as Json[]) ?? [])];
    const shortcuts = yaml.shortcuts(shell.shortcuts ?? [], mount);
    if (shortcuts.length) md["shortcuts"] = shortcuts;
    const values = (shell.headerValues ?? []).filter((v) => v && v.id).map((v) => stripUndefined({ id: v.id, label: text(v.label), value: v.value }));
    if (values.length) md["headerValues"] = values;
    const idle = yaml.idleSession(shell as unknown as Json, mount);
    if (idle) md["idleSession"] = idle;
    const caps = new Set<string>((md["requiredCapabilities"] as string[]) ?? []);
    if (md["sseUrl"]) caps.add("sse");
    if (md["commandCenterEnabled"]) caps.add("command-center");
    if (((md["contextSelectors"] as Json[]) ?? []).length) caps.add("context-selectors");
    if (((md["contextActions"] as Json[]) ?? []).length) caps.add("header-actions");
    md["requiredCapabilities"] = [...caps].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (const k of Object.keys(md)) if (md[k] === undefined) delete md[k];
  }

  /** The header widgets (slot `widgets`): the code shell's, then a WidgetSupplier's — which wins
   *  over the `@widget` fields (Java's WidgetSupplier). */
  private widgets(cls: Function, instance: object, shell: AppShell | undefined): ComponentDto[] {
    const components: unknown[] = [...(shell?.widgets ?? [])];
    const supplied = (instance as { widgets?: () => unknown[] }).widgets;
    if (typeof supplied === "function") components.push(...(supplied.call(instance) ?? []));
    else {
      for (const f of viewFields(cls)) {
        if (!f.has("widget") || !this.mapper.permitted(f)) continue;
        const v = (instance as Json)[f.name];
        if (v !== null && v !== undefined) components.push(v);
      }
    }
    return components.map((w) => ({ ...this.mapper.mapComponent(w as never), slot: "widgets" }));
  }
}

/** `@app({ idleTimeoutMinutes })` → the wire's idleSession (Java's AppShellExtrasMapper.idleSession). */
function idleSessionOf(options: { idleTimeoutMinutes?: number; idleWarningSeconds?: number; idleSignOutUrl?: string }, mount: string): Json | undefined {
  const minutes = Number(options.idleTimeoutMinutes ?? 0);
  if (!(minutes > 0)) return undefined;
  const timeout = minutes * 60;
  const warning = Math.max(5, Math.min(Number(options.idleWarningSeconds ?? 60) || 60, timeout));
  const signOut = options.idleSignOutUrl?.trim() || mount || "/";
  return { timeoutSeconds: timeout, warningSeconds: warning, signOutUrl: signOut, keepAliveActionId: "_keep-alive" };
}

/** Renders an app shell for a request (Java's render of the app, the ports' render_app). */
export function renderApp(handler: SyncHandler, appMapper: AppMapper, cls: Function, rq: RunActionRq, homeRouteOverride?: string, routedMount?: string): Increment {
  handler.ensureClassAccess(cls); // the shell and its menu, whatever led here
  const supplied = typeof (cls.prototype as { getApp?: unknown }).getApp === "function";
  const t = handler.target(rq);
  const component = appMapper.mapApp(cls);
  const md = component["metadata"] as Json;
  if (homeRouteOverride) md["homeRoute"] = homeRouteOverride;
  const shellBackLink = supplied ? (new (cls as new () => { getApp(): AppShell })().getApp()?.backLink ?? undefined) : undefined;
  if (md["noBreadcrumbs"] && (shellBackLink ?? appOptions(cls).backLink ?? "").toUpperCase() === "PARENT") {
    const [route, label] = parentLink(handler.registry, md["rootRoute"] as string);
    md["backRoute"] = route;
    md["backLabel"] = handler.mapper.optT(label);
  }
  if (routedMount !== undefined) asRoutedMaster(handler, md, cls, routedMount, rq);
  const home = routedMount !== undefined ? undefined : (md["homeRoute"] as string | undefined);
  if (routedMount !== undefined) {
    // the routed master's home is its TAB's screen (Java's RouteChains.screenFor)
    const chain = chainLinks(handler.routes, md["homeRoute"] as string | undefined);
    const leaf = chain[chain.length - 1]?.[0].viewModel;
    if (leaf) md["homeServerSideType"] = leaf;
  }
  if (home && !home.endsWith("_page") && !home.endsWith("_no_home_route")) {
    const homeType = handler.registry.resolve(undefined, home);
    if (homeType && homeType !== cls) md["homeServerSideType"] = typeName(homeType);
  }
  return increment({
    commands: supplied ? [] : [{ targetComponentId: t, type: "SetWindowTitle", data: handler.mapper.T(md["title"] as string) }],
    fragments: [{ targetComponentId: t, component, action: "Replace" }],
  });
}

export function parentLink(registry: MateuRegistry, appRoute: string | undefined): [string | undefined, string | undefined] {
  let path = trimTrailingSlashes(appRoute ?? "");
  while (path.lastIndexOf("/") > 0) {
    path = path.slice(0, path.lastIndexOf("/"));
    const screen = registry.resolve(undefined, path);
    if (!screen) continue;
    const title = classMarker<string>(screen, "title");
    const segment = path.slice(path.lastIndexOf("/") + 1);
    return [path, title && title.trim() ? title : humanizeConstant(segment.replace(/-/g, " "))];
  }
  return [undefined, undefined];
}

/** An app the authored route table binds at `mount` with CHILDREN (a record master): with no menu
 * of its own it offers its visible children as its tabs (label = the child's title, else its
 * segment), its route is the mount, and its home is the rest of the request path — or, reached on
 * its own, its default tab (Java's AppMenuBuilder.childRouteTabs + HomeRouteResolver). */
function asRoutedMaster(handler: SyncHandler, md: Json, cls: Function, mount: string, rq: RunActionRq): void {
  const requested = "/" + normalizeRoute(rq.route);
  const authorized = (g: AccessGate | undefined) => handler.mapper.authorized(g);
  const children = visibleChildrenOf(handler.routes, mount, authorized);
  if (!((md["menu"] as Json[]) ?? []).length && children.length) {
    md["menu"] = children.map((child) =>
      stripUndefined({
        label: handler.mapper.T(tabLabel(handler.registry, child.entry, child.relative)),
        route: child.path,
        serverSideType: typeName(cls),
        consumedRoute: mount,
        path: child.relative,
        uriPrefix: mount,
        visible: true,
        selected: child.path === requested || undefined,
        submenus: [],
      }),
    );
    md["totalMenuOptions"] = children.length;
  }
  md["route"] = mount;
  md["rootRoute"] = mount;
  if (requested.length > mount.length) md["homeRoute"] = requested;
  else {
    const defaultChild = defaultChildPath(handler.routes, mount, authorized);
    if (defaultChild !== undefined) md["homeRoute"] = defaultChild;
  }
  md["homeConsumedRoute"] = mount;
}

function blankToUndefined(s: string | undefined): string | undefined {
  return s && s.trim() ? s : undefined;
}
