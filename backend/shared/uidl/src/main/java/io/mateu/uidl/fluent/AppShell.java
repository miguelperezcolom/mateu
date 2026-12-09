package io.mateu.uidl.fluent;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.interfaces.Actionable;
import java.util.List;
import lombok.Builder;
import lombok.Singular;
import lombok.With;

/** The application frame: title, menu, header widgets, layout variant and home route of an app. */
@Builder
@With
public record AppShell(
    String clientSideComponentId,
    String route,
    String homeRoute,
    String homeBaseUrl,
    String homeServerSideType,
    String homeUriPrefix,
    String homeConsumedRoute,
    String serverSideType,
    String favicon,
    String pageTitle,
    String title,
    String subtitle,
    @Singular("menuItem") List<Actionable> menu,
    AppVariant variant,
    AppLayout layout,
    @Singular List<Component> widgets,
    boolean drawerClosed,
    String style,
    String cssClasses,
    String logo,
    /**
     * The app's brand accent, a CSS colour — the data-authored twin of {@code @App(accentColor)}.
     * Blank/null: none. When both are present the shell's own value wins.
     */
    String accentColor,
    /**
     * The way back up from this app — the twin of {@code @App(backLink)}: {@code PARENT} draws a
     * single "← Parent" link instead of breadcrumbs (a record master whose tabs are pages). Null:
     * the {@code @App} value, else breadcrumbs.
     */
    io.mateu.uidl.annotations.BackLink backLink,
    /**
     * The shell's FLOWS: actions declared with {@code steps} (the same shape a page definition's
     * {@code actions:} has). A menu leaf whose single rule is {@code RunAction} naming one of them
     * runs its lowered commands in the browser — no server round-trip, so it also works in a static
     * bundle. An action without steps is an ordinary app-level action dispatched to the server.
     */
    @Singular List<Action> actions,
    /** The theme toggle — the data-authored twin of {@code @App(themeToggle)}. Null: the class. */
    Boolean themeToggle,
    /** The command center — the twin of {@code @App(commandCenter)}. Null: the class. */
    Boolean commandCenter,
    /** No nav chrome (implies the command center) — the twin of {@code @App(chromeless)}. */
    Boolean chromeless,
    /** Access keys mode — the twin of {@code @App(accessKeys)}. Null: the class. */
    @Experimental("access keys (since 3.0)") Boolean accessKeys,
    /** App-wide keyboard shortcuts / quick-launch codes — the twin of {@code @AppShortcut}. */
    @Experimental("app shortcuts (since 3.0, E2 patterns)") @Singular
        List<io.mateu.uidl.data.AppShortcutEntry> shortcuts,
    /** Live header values, with their initial value — the twin of {@code HeaderValuesSupplier}. */
    @Experimental("live header values (since 3.0, E2 patterns)") @Singular
        List<io.mateu.uidl.data.HeaderValue> headerValues,
    /** The live event stream — the twin of {@code @App(liveUpdates)}. Null: the class. */
    @Experimental("live header values (since 3.0, E2 patterns)") Boolean liveUpdates,
    /** Idle-session timeout in minutes — the twin of {@code @App(idleTimeoutMinutes)}. */
    @Experimental("idle-session warning (since 3.0, E2 patterns)") Integer idleTimeoutMinutes,
    /** The idle warning's countdown in seconds — the twin of {@code @App(idleWarningSeconds)}. */
    @Experimental("idle-session warning (since 3.0, E2 patterns)") Integer idleWarningSeconds,
    /** Where the idle warning's "Sign out" goes — the twin of {@code @App(idleSignOutUrl)}. */
    @Experimental("idle-session warning (since 3.0, E2 patterns)") String idleSignOutUrl,
    /**
     * "Open on mobile" — the twin of {@code @App(mobileQr)} (YAML {@code mobileQr: true}). Null:
     * the class.
     */
    @Experimental("mobile app (since 3.0)") Boolean mobileQr,
    /**
     * Application context pickers on the header — the data twin of {@code @AppContext} fields:
     * static options or a REST source each.
     */
    @Experimental("YAML app shell extras (since 3.0)") @Singular
        List<io.mateu.uidl.data.AppContextSelector> contextSelectors,
    /**
     * Header action buttons (and dropdowns) — the data twin of {@code AppActionsSupplier}: each
     * navigates ({@code route}) or runs an action of the shell / the action catalogue.
     */
    @Experimental("YAML app shell extras (since 3.0)") @Singular
        List<io.mateu.uidl.data.AppHeaderAction> headerActions,
    /** The notification inbox fed by REST sources — the twin of {@code NotificationsSupplier}. */
    @Experimental("YAML app shell extras (since 3.0)")
        io.mateu.uidl.data.AppNotificationsSource notifications,
    /**
     * The palette's entity search fed by a REST source — the twin of {@code GlobalSearchSupplier}.
     */
    @Experimental("YAML app shell extras (since 3.0)")
        io.mateu.uidl.data.AppGlobalSearchSource globalSearch,
    /**
     * The AI assistant chat — the data twin of {@code @AI} (YAML {@code ai: {sse, mcp, upload,
     * followLabel, followingLabel, conversations}}). Null: the class.
     */
    @Experimental("AI chat panel and MCP wiring") io.mateu.uidl.data.AppAiChat ai,
    /** Record presence — the twin of {@code @App(presence)} (YAML {@code presence: true}). */
    @Experimental("record presence (3.0)") Boolean presence,
    /**
     * The colour scheme the app opens in until the user flips the theme toggle — the twin of
     * {@code @App(defaultColorScheme)} (YAML {@code defaultColorScheme: dark}). Null: the class.
     */
    ColorScheme defaultColorScheme,
    /**
     * The page width of every page that declares none — the twin of {@code @App(pageWidth)} (YAML
     * {@code pageWidth: FULL_WIDTH}). Null or {@code AUTO}: the class, else the renderer infers it.
     * When both are present the shell's own value wins.
     */
    io.mateu.uidl.annotations.PageWidthStyle pageWidth,
    /**
     * How dense every screen is — the twin of {@code @App(density)} (YAML {@code density:
     * COMPACT}). Null: the class. When both are present the shell's own value wins.
     */
    @Experimental("app-wide density (3.0.23)") io.mateu.uidl.annotations.Density density,
    /**
     * The user's density switch — the twin of {@code @App(densityToggle)} (YAML {@code
     * densityToggle: true}). Null: the class.
     */
    @Experimental("app-wide density (3.0.23)") Boolean densityToggle,
    /** WebMCP tools — the twin of {@code @App(webMcp)} (YAML {@code webMcp: true}). */
    @Experimental("WebMCP (3.0)") Boolean webMcp)
    implements Component, PageMainContent {

  public AppShell {
    menu = menu != null ? menu : List.of();
    actions = actions != null ? actions : List.of();
    shortcuts = shortcuts != null ? shortcuts : List.of();
    headerValues = headerValues != null ? headerValues : List.of();
    contextSelectors = contextSelectors != null ? contextSelectors : List.of();
    headerActions = headerActions != null ? headerActions : List.of();
    // A shell federating remote sections that names no variant is drawn MENU_ON_TOP, as it always
    // was: the browser used to force that variant on any shell with remotes, and now respects the
    // one the app declares instead.
    variant =
        variant != null ? variant : hasRemoteMenu(menu) ? AppVariant.MENU_ON_TOP : AppVariant.TABS;
    layout = layout != null ? layout : AppLayout.SINGLE_SLOT;
    route = route != null ? route : "";
  }

  /** The shell before the app-wide density and WebMCP (3.0.23) — kept for binary compatibility. */
  public AppShell(
      String clientSideComponentId,
      String route,
      String homeRoute,
      String homeBaseUrl,
      String homeServerSideType,
      String homeUriPrefix,
      String homeConsumedRoute,
      String serverSideType,
      String favicon,
      String pageTitle,
      String title,
      String subtitle,
      List<Actionable> menu,
      AppVariant variant,
      AppLayout layout,
      List<Component> widgets,
      boolean drawerClosed,
      String style,
      String cssClasses,
      String logo,
      String accentColor,
      io.mateu.uidl.annotations.BackLink backLink,
      List<Action> actions,
      Boolean themeToggle,
      Boolean commandCenter,
      Boolean chromeless,
      Boolean accessKeys,
      List<io.mateu.uidl.data.AppShortcutEntry> shortcuts,
      List<io.mateu.uidl.data.HeaderValue> headerValues,
      Boolean liveUpdates,
      Integer idleTimeoutMinutes,
      Integer idleWarningSeconds,
      String idleSignOutUrl,
      Boolean mobileQr,
      List<io.mateu.uidl.data.AppContextSelector> contextSelectors,
      List<io.mateu.uidl.data.AppHeaderAction> headerActions,
      io.mateu.uidl.data.AppNotificationsSource notifications,
      io.mateu.uidl.data.AppGlobalSearchSource globalSearch,
      io.mateu.uidl.data.AppAiChat ai,
      Boolean presence,
      ColorScheme defaultColorScheme,
      io.mateu.uidl.annotations.PageWidthStyle pageWidth) {
    this(
        clientSideComponentId,
        route,
        homeRoute,
        homeBaseUrl,
        homeServerSideType,
        homeUriPrefix,
        homeConsumedRoute,
        serverSideType,
        favicon,
        pageTitle,
        title,
        subtitle,
        menu,
        variant,
        layout,
        widgets,
        drawerClosed,
        style,
        cssClasses,
        logo,
        accentColor,
        backLink,
        actions,
        themeToggle,
        commandCenter,
        chromeless,
        accessKeys,
        shortcuts,
        headerValues,
        liveUpdates,
        idleTimeoutMinutes,
        idleWarningSeconds,
        idleSignOutUrl,
        mobileQr,
        contextSelectors,
        headerActions,
        notifications,
        globalSearch,
        ai,
        presence,
        defaultColorScheme,
        pageWidth,
        null,
        null,
        null);
  }

  /** The shell before the app-wide page width (3.0.22) — kept for binary compatibility. */
  public AppShell(
      String clientSideComponentId,
      String route,
      String homeRoute,
      String homeBaseUrl,
      String homeServerSideType,
      String homeUriPrefix,
      String homeConsumedRoute,
      String serverSideType,
      String favicon,
      String pageTitle,
      String title,
      String subtitle,
      List<Actionable> menu,
      AppVariant variant,
      AppLayout layout,
      List<Component> widgets,
      boolean drawerClosed,
      String style,
      String cssClasses,
      String logo,
      String accentColor,
      io.mateu.uidl.annotations.BackLink backLink,
      List<Action> actions,
      Boolean themeToggle,
      Boolean commandCenter,
      Boolean chromeless,
      Boolean accessKeys,
      List<io.mateu.uidl.data.AppShortcutEntry> shortcuts,
      List<io.mateu.uidl.data.HeaderValue> headerValues,
      Boolean liveUpdates,
      Integer idleTimeoutMinutes,
      Integer idleWarningSeconds,
      String idleSignOutUrl,
      Boolean mobileQr,
      List<io.mateu.uidl.data.AppContextSelector> contextSelectors,
      List<io.mateu.uidl.data.AppHeaderAction> headerActions,
      io.mateu.uidl.data.AppNotificationsSource notifications,
      io.mateu.uidl.data.AppGlobalSearchSource globalSearch,
      io.mateu.uidl.data.AppAiChat ai,
      Boolean presence,
      ColorScheme defaultColorScheme) {
    this(
        clientSideComponentId,
        route,
        homeRoute,
        homeBaseUrl,
        homeServerSideType,
        homeUriPrefix,
        homeConsumedRoute,
        serverSideType,
        favicon,
        pageTitle,
        title,
        subtitle,
        menu,
        variant,
        layout,
        widgets,
        drawerClosed,
        style,
        cssClasses,
        logo,
        accentColor,
        backLink,
        actions,
        themeToggle,
        commandCenter,
        chromeless,
        accessKeys,
        shortcuts,
        headerValues,
        liveUpdates,
        idleTimeoutMinutes,
        idleWarningSeconds,
        idleSignOutUrl,
        mobileQr,
        contextSelectors,
        headerActions,
        notifications,
        globalSearch,
        ai,
        presence,
        defaultColorScheme,
        null,
        null);
  }

  /** The shell before its default colour scheme (3.0.20) — kept for binary compatibility. */
  public AppShell(
      String clientSideComponentId,
      String route,
      String homeRoute,
      String homeBaseUrl,
      String homeServerSideType,
      String homeUriPrefix,
      String homeConsumedRoute,
      String serverSideType,
      String favicon,
      String pageTitle,
      String title,
      String subtitle,
      List<Actionable> menu,
      AppVariant variant,
      AppLayout layout,
      List<Component> widgets,
      boolean drawerClosed,
      String style,
      String cssClasses,
      String logo,
      String accentColor,
      io.mateu.uidl.annotations.BackLink backLink,
      List<Action> actions,
      Boolean themeToggle,
      Boolean commandCenter,
      Boolean chromeless,
      Boolean accessKeys,
      List<io.mateu.uidl.data.AppShortcutEntry> shortcuts,
      List<io.mateu.uidl.data.HeaderValue> headerValues,
      Boolean liveUpdates,
      Integer idleTimeoutMinutes,
      Integer idleWarningSeconds,
      String idleSignOutUrl,
      Boolean mobileQr,
      List<io.mateu.uidl.data.AppContextSelector> contextSelectors,
      List<io.mateu.uidl.data.AppHeaderAction> headerActions,
      io.mateu.uidl.data.AppNotificationsSource notifications,
      io.mateu.uidl.data.AppGlobalSearchSource globalSearch,
      io.mateu.uidl.data.AppAiChat ai,
      Boolean presence) {
    this(
        clientSideComponentId,
        route,
        homeRoute,
        homeBaseUrl,
        homeServerSideType,
        homeUriPrefix,
        homeConsumedRoute,
        serverSideType,
        favicon,
        pageTitle,
        title,
        subtitle,
        menu,
        variant,
        layout,
        widgets,
        drawerClosed,
        style,
        cssClasses,
        logo,
        accentColor,
        backLink,
        actions,
        themeToggle,
        commandCenter,
        chromeless,
        accessKeys,
        shortcuts,
        headerValues,
        liveUpdates,
        idleTimeoutMinutes,
        idleWarningSeconds,
        idleSignOutUrl,
        mobileQr,
        contextSelectors,
        headerActions,
        notifications,
        globalSearch,
        ai,
        presence,
        null,
        null,
        null);
  }

  /** The shell before record presence (3.0-beta) — kept for binary compatibility. */
  public AppShell(
      String clientSideComponentId,
      String route,
      String homeRoute,
      String homeBaseUrl,
      String homeServerSideType,
      String homeUriPrefix,
      String homeConsumedRoute,
      String serverSideType,
      String favicon,
      String pageTitle,
      String title,
      String subtitle,
      List<Actionable> menu,
      AppVariant variant,
      AppLayout layout,
      List<Component> widgets,
      boolean drawerClosed,
      String style,
      String cssClasses,
      String logo,
      String accentColor,
      io.mateu.uidl.annotations.BackLink backLink,
      List<Action> actions,
      Boolean themeToggle,
      Boolean commandCenter,
      Boolean chromeless,
      Boolean accessKeys,
      List<io.mateu.uidl.data.AppShortcutEntry> shortcuts,
      List<io.mateu.uidl.data.HeaderValue> headerValues,
      Boolean liveUpdates,
      Integer idleTimeoutMinutes,
      Integer idleWarningSeconds,
      String idleSignOutUrl,
      Boolean mobileQr,
      List<io.mateu.uidl.data.AppContextSelector> contextSelectors,
      List<io.mateu.uidl.data.AppHeaderAction> headerActions,
      io.mateu.uidl.data.AppNotificationsSource notifications,
      io.mateu.uidl.data.AppGlobalSearchSource globalSearch,
      io.mateu.uidl.data.AppAiChat ai) {
    this(
        clientSideComponentId,
        route,
        homeRoute,
        homeBaseUrl,
        homeServerSideType,
        homeUriPrefix,
        homeConsumedRoute,
        serverSideType,
        favicon,
        pageTitle,
        title,
        subtitle,
        menu,
        variant,
        layout,
        widgets,
        drawerClosed,
        style,
        cssClasses,
        logo,
        accentColor,
        backLink,
        actions,
        themeToggle,
        commandCenter,
        chromeless,
        accessKeys,
        shortcuts,
        headerValues,
        liveUpdates,
        idleTimeoutMinutes,
        idleWarningSeconds,
        idleSignOutUrl,
        mobileQr,
        contextSelectors,
        headerActions,
        notifications,
        globalSearch,
        ai,
        null,
        null,
        null,
        null);
  }

  private static boolean hasRemoteMenu(List<Actionable> menu) {
    for (Actionable option : menu) {
      if (option instanceof io.mateu.uidl.data.RemoteMenu) {
        return true;
      }
      if (option instanceof io.mateu.uidl.data.Menu group
          && group.submenu() != null
          && hasRemoteMenu(group.submenu())) {
        return true;
      }
    }
    return false;
  }
}
