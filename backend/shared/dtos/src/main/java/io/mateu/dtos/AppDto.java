package io.mateu.dtos;

import java.util.Collections;
import java.util.List;
import lombok.Builder;
import lombok.With;

@Builder
@With
public record AppDto(
    String route,
    AppVariantDto variant,
    AppLayoutDto layout,
    String icon,
    String logo,
    String title,
    String subtitle,
    String favicon,
    List<MenuOptionDto> menu,
    int totalMenuOptions,
    String homeRoute,
    String homeConsumedRoute,
    String homeBaseUrl,
    String homeServerSideType,
    String homeUriPrefix,
    String serverSideType,
    String loginUrl,
    String welcomeMessage,
    String logoutUrl,
    List<AppDescriptorDto> apps,
    boolean drawerClosed,
    String style,
    String cssClasses,
    ComponentDto home,
    String rootRoute,
    String sseUrl,
    String mcpUrl,
    String uploadUrl,
    /**
     * The text of the chat panel's Follow mode button while it is off ({@code @AI(followLabel)},
     * YAML {@code ai.followLabel}); null = the renderer's own ("Follow", "Seguir").
     */
    String followLabel,
    /**
     * The text of the Follow mode button while it is on ({@code @AI(followingLabel)}, YAML {@code
     * ai.followingLabel}); null = the renderer's own ("Following", "Siguiendo").
     */
    String followingLabel,
    /**
     * Where the agent keeps the user's conversations ({@code @AI(conversations)}, YAML {@code
     * ai.conversations}); null = none: the chat panel offers no New conversation or History.
     */
    String conversationsUrl,
    List<FabDto> fabs,
    boolean themeToggle,
    List<AppContextSelectorDto> contextSelectors,
    List<AppHeaderActionDto> contextActions,
    boolean notificationsEnabled,
    boolean globalSearchEnabled,
    boolean commandCenterEnabled,
    boolean chromeless,
    boolean accessKeys,
    /**
     * "Open on mobile" ({@code @App(mobileQr)}): the header shows the action that opens the QR to
     * add this UI to the Mateu mobile app.
     */
    boolean mobileQr,
    /** {@code @NoBreadcrumbs} on the shell: no automatic breadcrumb trail on any of its pages. */
    boolean noBreadcrumbs,
    /**
     * The label of the shell's own "ask" FAB ({@code @App(askLabel)}); blank = the renderer's own
     * (Redwood: "Ask Oracle").
     */
    String askLabel,
    /**
     * The icon of the shell's own "ask" FAB ({@code @App(askIcon)}): an initial, an image path/url
     * or an icon name; blank = the renderer's own (Redwood: the Oracle "O").
     */
    String askIcon,
    /**
     * The app's brand accent ({@code @App(accentColor)}), a CSS colour; null = no accent. Not the
     * primary colour: the shell draws it on the console name, the welcome hero and the Section dash
     * (the rule under a section title).
     */
    String accentColor,
    /**
     * The app's REST source catalogue: every named endpoint its screens reference, declared once.
     * App-wide configuration, so it travels with the shell rather than on every response.
     */
    List<RestSourceEntryDto> restSources,
    /**
     * The app's APP-SCOPE data source: a reference the shell fetches ONCE on boot into the app-data
     * store, shared across routes. Declared by a mount's root route {@code appData} in routes.yaml.
     */
    RestDataSourceDto appDataSource,
    /**
     * The capability tokens this app REQUIRES from whatever renderer/shell hosts it (see {@code
     * io.mateu.uidl.Capabilities}). A host compares them against what its renderer PROVIDES and
     * reports what is missing instead of rendering a broken screen — compatibility by capability,
     * not by version. Mostly derived from the app's own metadata, plus any {@code @App(requires)}.
     */
    List<String> requiredCapabilities,
    /**
     * The app's business-component catalogue (coherence-plan #13): every named composition its
     * screens reference by {@code ComponentRef}, already mapped to the wire. App-wide, so it
     * travels with the shell — and it is what lets a reference resolve with no backend (the
     * client-side expander looks a name up here). Empty for an app that declares none.
     */
    List<ComponentEntryDto> components,
    /**
     * {@code @App(backLink = PARENT)}: the route of the "← Parent" link (the nearest route above
     * the app's own that answers a screen). Null when the app keeps its breadcrumbs.
     */
    String backRoute,
    /** The label of the "← Parent" link: the parent screen's title. */
    String backLabel,
    /**
     * The UI language for this request, a BCP 47 tag ({@code Translator.locale}); null = let the
     * browser decide. The web client sets it on {@code <html lang>} and draws its chrome in it.
     */
    String locale,
    /**
     * The shell's declared actions ({@code AppShell.actions}): a flow travels with its steps
     * lowered to {@code commands}, which the client applies when a menu leaf's {@code RunAction}
     * rule names it — no server round-trip. Empty for a shell that declares none.
     */
    List<ActionDto> actions,
    /**
     * The app's ACTION catalogue ({@code specs/ui/actions.yaml} + {@code ActionCatalogSupplier}
     * beans): named client-runnable actions, each flow lowered to {@code commands} like {@link
     * #actions}. A client resolves an id its owner (the page, the shell) does not declare against
     * this list before falling back to a server dispatch. Empty when the app declares none.
     */
    List<ActionDto> actionCatalogue,
    /**
     * True when the server runs in SAMPLE mode ({@code mateu.sources.mock=true}): REST sources that
     * carry sample data answer with it instead of being called, on the proxied leg (server) AND the
     * direct one (browser) — so the client needs to know. Null (absent) otherwise: never silently
     * in production.
     */
    Boolean mockSources,
    /** App-wide keyboard shortcuts and quick-launch codes ({@code @AppShortcut}). */
    List<AppShortcutDto> shortcuts,
    /** Live values on the header ({@code HeaderValuesSupplier}), changed by UpdateHeaderValue. */
    List<HeaderValueDto> headerValues,
    /**
     * {@code @App(liveUpdates)}: the browser keeps one app event stream open (the {@code
     * _live-updates} app-level action over the SSE endpoint) to receive header-value changes.
     */
    boolean liveUpdates,
    /** {@code @App(idleTimeoutMinutes)}: the idle-session warning; null = off. */
    IdleSessionDto idleSession,
    /**
     * The inbox of a data-authored shell ({@code notifications.source}): the browser lists the
     * notifications from this REST source instead of the {@code _notifications-list} action of a
     * {@code NotificationsSupplier} class. {@code null} = the class decides (or no inbox).
     */
    RestDataSourceDto notificationsSource,
    /** The "mark as read" call of that inbox ({@code notifications.markRead}); null = none. */
    RestDataSourceDto notificationsReadSource,
    /**
     * The palette's entity search of a data-authored shell ({@code globalSearch.source}): fetched
     * with {@code ${state.searchText}} instead of the {@code _globalsearch} action. {@code null} =
     * the class decides (or no data search).
     */
    RestDataSourceDto globalSearchSource,
    /**
     * Live UI push is on ({@code mateu.mcp.enabled} + {@code mateu.mcp.push.enabled}): the UI opens
     * its per-tab agent channel (the {@code _agent-channel} app-level action over the SSE endpoint)
     * and offers "Connect AI" (pairing with an MCP caller). False otherwise.
     */
    boolean agentPush,
    /**
     * {@code @App(osNotifications = true)}: the app opts in to OS-level notifications (a new inbox
     * entry, a background task that finished) while it is not in front. The renderer asks the
     * user's permission only from a user gesture. False otherwise.
     */
    boolean osNotifications,
    /**
     * Remote push is on for this app: {@code osNotifications} is on AND the server can send pushes
     * (a {@code PushSender} bean, or {@code mateu.push.expo.enabled=true}). A phone app then
     * registers its push token with the reserved {@code _push-register} action, so a notification
     * reaches the phone while the app is suspended or closed. False otherwise.
     */
    boolean pushNotifications,
    /**
     * {@code @App(presence = true)}: record pages tell who else has the same record open and who is
     * editing it (the {@code _presence} app-level action + {@code PresenceChanged} commands on the
     * app event stream). False otherwise.
     */
    boolean presence,
    /**
     * The signed-in user, for the header's user menu (avatar or initials, the name, Sign out inside
     * it): read off the identity the framework authenticated, or an app's {@code
     * UserProfileSupplier}. Null for an anonymous caller. Display only.
     */
    UserProfileDto user,
    /**
     * Whether the app has at least one offline dataset the caller may hold: a device may then ask
     * for the offline manifest ({@code _offline-manifest}) and keep working without connection on
     * the screens bound to it. False otherwise. Experimental.
     */
    boolean offline,
    /**
     * {@code @App(webMcp = true)}: in a browser that implements WebMCP the page offers the
     * browser's agent tools to read and operate the screen on display, as the user. False
     * otherwise. Experimental.
     */
    boolean webMcp,
    /**
     * The caller's saved listing views are kept on the SERVER (the {@code _saved-views-*} app-level
     * actions): the app keeps them there ({@code mateu.saved-views.storage}, default {@code
     * server}) and the caller signed in. False = the renderer keeps them in the browser.
     * Experimental.
     */
    boolean savedViewsOnServer,
    /**
     * The colour scheme the app opens in until the user flips the theme toggle
     * ({@code @App(defaultColorScheme)}, YAML {@code defaultColorScheme}): {@code "light"} or
     * {@code "dark"}; null = follow the device. The user's stored choice always wins.
     */
    String defaultColorScheme,
    /**
     * The app's default page width ({@code @App(pageWidth)}, YAML {@code AppShell.pageWidth}) as a
     * wire name ({@code fixed}|{@code fullWidth}|{@code edgeToEdge}): a page that declares no width
     * takes it before the renderer infers one — declared page &gt; app default &gt; inferred. Null
     * = no app default (the inference decides, as before).
     */
    String pageWidth,
    /**
     * How dense every screen is ({@code @App(density)}, YAML {@code AppShell.density}): {@code
     * "compact"}; null = the design system's ordinary density.
     */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String density,
    /**
     * {@code @App(densityToggle)}: the header offers a "Compact view" switch whose choice (kept by
     * the browser / device) wins over {@link #density}.
     */
    boolean densityToggle)
    implements ComponentMetadataDto {

  public AppDto {
    variant = variant != null ? variant : AppVariantDto.TABS;
    layout = layout != null ? layout : AppLayoutDto.SINGLE_SLOT;
    menu = Collections.unmodifiableList(menu != null ? menu : List.of());
    apps = Collections.unmodifiableList(apps != null ? apps : List.of());
    contextSelectors =
        Collections.unmodifiableList(contextSelectors != null ? contextSelectors : List.of());
    contextActions =
        Collections.unmodifiableList(contextActions != null ? contextActions : List.of());
    restSources = Collections.unmodifiableList(restSources != null ? restSources : List.of());
    requiredCapabilities =
        Collections.unmodifiableList(
            requiredCapabilities != null ? requiredCapabilities : List.of());
    components = Collections.unmodifiableList(components != null ? components : List.of());
    actions = Collections.unmodifiableList(actions != null ? actions : List.of());
    actionCatalogue =
        Collections.unmodifiableList(actionCatalogue != null ? actionCatalogue : List.of());
    shortcuts = Collections.unmodifiableList(shortcuts != null ? shortcuts : List.of());
    headerValues = Collections.unmodifiableList(headerValues != null ? headerValues : List.of());
  }

  @Override
  public AppVariantDto variant() {
    return variant != null ? variant : AppVariantDto.TABS;
  }

  @Override
  public AppLayoutDto layout() {
    return layout != null ? layout : AppLayoutDto.SINGLE_SLOT;
  }

  @Override
  public List<MenuOptionDto> menu() {
    return Collections.unmodifiableList(menu != null ? menu : List.of());
  }

  @Override
  public List<AppDescriptorDto> apps() {
    return Collections.unmodifiableList(apps != null ? apps : List.of());
  }

  public List<String> requiredCapabilities() {
    return Collections.unmodifiableList(
        requiredCapabilities != null ? requiredCapabilities : List.of());
  }
}
