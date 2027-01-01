// App shells authored in code (Java's AppSupplier / MenuSupplier + fluent AppShell).

/** A section served by another Mateu app (Java's `RemoteMenu`): the browser asks `baseUrl` for its menu and puts it
 *  where the entry is. */
export interface RemoteMenu {
  baseUrl: string;
  /** The section's screens live under this path; default: the entry's own name. */
  path?: string;
  route?: string;
  consumedRoute?: string;
  serverSideType?: string;
  /** Its entries go straight into the shell's menu, not under one of their own. */
  explode?: boolean;
  /** Not shown in the menu. */
  hidden?: boolean;
}

/** A menu entry of a code-authored shell. */
export interface MenuEntry {
  label: string;
  route?: string;
  /** A section of another app; `label` "" = named after its path. */
  remote?: RemoteMenu;
  /** "cards": a group that opens as a card panel. */
  display?: "cards";
  description?: string;
  icon?: string;
  image?: string;
  submenus?: MenuEntry[];
  rules?: Record<string, unknown>[];
}

/** A header context selector of a code shell (the twin of `@appContext`). */
export interface AppContextSelector {
  fieldName: string;
  label?: string;
  options?: { value: string; label?: string }[];
  /** The option taken while the user has picked none. */
  defaultValue?: string;
}

/** A keyboard shortcut of the shell (the twin of `@appShortcut`): a route or an action. */
export interface AppShortcutEntry {
  key?: string;
  route?: string;
  actionId?: string;
  label?: string;
  code?: string;
}

/** A live value in the app header (`UICommand.updateHeaderValue` / LiveHeaderValues update it). */
export interface HeaderValue {
  id: string;
  label?: string;
  value?: string;
}

/** The AI chat of a code shell. */
export interface AppAiChat {
  sse?: string;
  mcp?: string;
  upload?: string;
  followLabel?: string;
  followingLabel?: string;
}

/** Header widgets computed per request (wins over the `@widget` fields). */
export interface WidgetSupplier {
  widgets(): import("./components.js").Component[];
}

export interface AppShell {
  title?: string;
  subtitle?: string;
  variant?: string;
  homeRoute?: string;
  menu?: MenuEntry[];
  /** "parent": one "← Parent" link replaces the breadcrumb trail. */
  backLink?: "parent" | "none";
  /** The width of every page that declares none; unset = the `@app` decorator decides. */
  pageWidth?: "fixed" | "fullWidth" | "edgeToEdge";
  /** The app-wide density (twin of `@app({ density })`); undefined = the decorator decides. */
  density?: "compact" | "dense" | "default";
  /** Offers the user a "Compact view" switch (twin of `@app({ densityToggle })`); undefined = the decorator. */
  densityToggle?: boolean;
  /** The scheme the app opens in (twin of `@app({ defaultColorScheme })`); undefined = the decorator. */
  defaultColorScheme?: "light" | "dark" | "system";
  // ── everything else a code shell can carry (the twin of a YAML `type: AppShell`); a member left
  //    undefined keeps what the `@app` decorator says ──
  homeBaseUrl?: string;
  homeServerSideType?: string;
  homeUriPrefix?: string;
  homeConsumedRoute?: string;
  layout?: "SINGLE_SLOT" | "SPLIT";
  logo?: string;
  favicon?: string;
  drawerClosed?: boolean;
  style?: string;
  cssClasses?: string;
  accentColor?: string;
  themeToggle?: boolean;
  commandCenter?: boolean;
  chromeless?: boolean;
  accessKeys?: boolean;
  mobileQr?: boolean;
  liveUpdates?: boolean;
  presence?: boolean;
  idleTimeoutMinutes?: number;
  idleWarningSeconds?: number;
  idleSignOutUrl?: string;
  shortcuts?: AppShortcutEntry[];
  headerValues?: HeaderValue[];
  contextSelectors?: AppContextSelector[];
  headerActions?: AppHeaderAction[];
  ai?: AppAiChat;
  /** Components in the header's `widgets` slot. */
  widgets?: import("./components.js").Component[];
}

/** An app whose whole shell is computed at request time. */
export interface AppSupplier {
  getApp(): AppShell;
}

/** An app whose menu is computed at request time. */
export interface MenuSupplier {
  menu(): MenuEntry[];
}

/** The hierarchical-action members of an app header entry. */
export interface AppHeaderActionOptions {
  /** The heading of the section this entry belongs to inside its menu. */
  section?: string;
  /** Draws a separator before this entry inside its menu. */
  separatorBefore?: boolean;
  /** Rendered disabled (decided on the server, on every shell build). */
  disabled?: boolean;
  /** The `${…}` text shown while the entry is disabled; also the server's refusal. */
  disabledReason?: string;
  /** The `${…}` question the client asks (OK/Cancel) before dispatching. */
  confirm?: string;
  /** An expression over appState / appData; falsy → disabled. Re-checked by the server (appState only). */
  enabledWhen?: string;
  /** An expression over appState / appData; falsy → not drawn. */
  visibleWhen?: string;
}

/** A button (or a dropdown, with children) on the app header. */
export class AppHeaderAction {
  readonly section?: string;
  readonly separatorBefore?: boolean;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly confirm?: string;
  readonly enabledWhen?: string;
  readonly visibleWhen?: string;

  constructor(
    readonly actionId: string | null,
    readonly label: string,
    readonly icon?: string,
    readonly children?: AppHeaderAction[],
    options: AppHeaderActionOptions = {},
  ) {
    Object.assign(this, options);
  }

  static menu(label: string, icon: string | undefined, children: AppHeaderAction[]): AppHeaderAction {
    return new AppHeaderAction(null, label, icon, children);
  }
}

export interface AppActionsSupplier {
  appActions(): AppHeaderAction[];
}

export const AppVariant = {
  AUTO: "AUTO",
  TABS: "TABS",
  MENU_ON_TOP: "MENU_ON_TOP",
  MENU_ON_LEFT: "MENU_ON_LEFT",
  HAMBURGER_MENU: "HAMBURGER_MENU",
  TILES: "TILES",
} as const;
