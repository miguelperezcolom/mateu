using System.Text.Json.Serialization;

namespace Mateu.Dtos;

public record AppMetadataDto(
    string Title,
    string Variant,
    IReadOnlyList<MenuItemDto> Menu) : ComponentMetadataDto
{
    public string Layout { get; init; } = "SINGLE_SLOT";
    public string HomeRoute { get; init; } = "";
    public string HomeConsumedRoute { get; init; } = "";

    /// <summary>The backend's public base URL — the shell loads its home content against it
    /// (mirrors AppDto.homeBaseUrl; without it the first auto-load fires page-relative).</summary>
    public string HomeBaseUrl { get; init; } = "";

    public string HomeServerSideType { get; init; } = "";

    /// <summary>The uri prefix the home's content lives under (a remote section's path); absent
    /// unless the shell names one. (Mirrors io.mateu.dtos.AppDto.homeUriPrefix.)</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? HomeUriPrefix { get; init; }
    public string ServerSideType { get; init; } = "";
    public string RootRoute { get; init; } = "";

    /// <summary>The mount's absolute base path — set for a declaratively-mapped app (the mount is
    /// its [UI] route); null for an AppSupplier that leaves its shell route unset. (Mirrors
    /// io.mateu.dtos.AppDto.route.)</summary>
    public string? Route { get; init; }

    /// <summary>Total number of menu options, submenus counted recursively. (Mirrors
    /// io.mateu.dtos.AppDto.totalMenuOptions.)</summary>
    public int TotalMenuOptions { get; init; }

    public string? Subtitle { get; init; }
    public string? LoginUrl { get; init; }
    public string? LogoutUrl { get; init; }

    /// <summary>SSE chat endpoint ([AI]); when set the renderer shows the floating AI chat.</summary>
    public string? SseUrl { get; init; }

    /// <summary>The text of the chat panel's Follow mode button while it is off ([AI(FollowLabel)]);
    /// null = the renderer's own, in the user's language. (Mirrors AppDto.followLabel.)</summary>
    public string? FollowLabel { get; init; }

    /// <summary>The text of the Follow mode button while it is on ([AI(FollowingLabel)]); null = the
    /// renderer's own. (Mirrors AppDto.followingLabel.)</summary>
    public string? FollowingLabel { get; init; }

    /// <summary>Where the agent keeps the user's conversations ([AI(Conversations)], YAML
    /// ai.conversations); null = none: the chat panel offers no New conversation or History.
    /// (Mirrors AppDto.conversationsUrl.)</summary>
    public string? ConversationsUrl { get; init; }

    public IReadOnlyList<AppContextSelectorDto> ContextSelectors { get; init; } = [];

    /// <summary>Header action buttons next to the context selectors (the app class implements
    /// IAppActionsSupplier); an entry with Children renders as a dropdown.</summary>
    public IReadOnlyList<AppHeaderActionDto> ContextActions { get; init; } = [];

    /// <summary>True when the app class implements INotificationsSupplier or declares
    /// [App(Inbox = true)] — the shell shows the header bell, fed by the _notifications-list/
    /// _notifications-read app-level actions.</summary>
    public bool NotificationsEnabled { get; init; }

    /// <summary>[App(OsNotifications = true)]: the renderer may raise OS-level notifications (a new
    /// inbox entry, a background task that finished) while the app is not in front — permission
    /// asked only from a user gesture. (Mirrors AppDto.osNotifications.) EXPERIMENTAL.</summary>
    public bool OsNotifications { get; init; }

    /// <summary>Remote push is on: OsNotifications AND the server sends pushes (an IPushSender
    /// service, or Mateu's Expo sender) — the phone app registers its push token with
    /// <c>_push-register</c>. (Mirrors AppDto.pushNotifications.) EXPERIMENTAL.</summary>
    public bool PushNotifications { get; init; }

    /// <summary>True when the app class implements IGlobalSearchSupplier — the command palette
    /// also searches ENTITIES through the app-level _globalsearch action.</summary>
    public bool GlobalSearchEnabled { get; init; }

    /// <summary>[App(CommandCenter=true)] — the always-present command-center FAB + full-screen
    /// palette (the Ask-Oracle pattern). Implied by Chromeless.</summary>
    public bool CommandCenterEnabled { get; init; }

    /// <summary>[App(Chromeless=true)] — drop the nav chrome; the command center is the only
    /// navigation (implies CommandCenterEnabled).</summary>
    public bool Chromeless { get; init; }

    /// <summary>[App(AccessKeys=true)] — keyboard access-keys mode: holding Alt shows a key next to
    /// every visible button and tab and Alt+key activates it. (Mirrors AppDto.accessKeys.)</summary>
    public bool AccessKeys { get; init; }

    /// <summary>[App(ThemeToggle=true)] — a light/dark switch on the app header. (Mirrors
    /// AppDto.themeToggle.)</summary>
    public bool ThemeToggle { get; init; }

    /// <summary>The colour scheme the app opens in until the user flips the theme toggle
    /// ([App(DefaultColorScheme)], YAML <c>defaultColorScheme</c>): "light" or "dark"; null = follow
    /// the device. (Mirrors io.mateu.dtos.AppDto.defaultColorScheme.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? DefaultColorScheme { get; init; }

    /// <summary>App-wide keyboard shortcuts and quick-launch codes ([AppShortcut]). (Mirrors
    /// io.mateu.dtos.AppDto.shortcuts.)</summary>
    public IReadOnlyList<AppShortcutDto> Shortcuts { get; init; } = [];

    /// <summary>Live values on the header (IHeaderValuesSupplier), changed by UpdateHeaderValue.
    /// (Mirrors AppDto.headerValues.)</summary>
    public IReadOnlyList<HeaderValueDto> HeaderValues { get; init; } = [];

    /// <summary>[App(LiveUpdates)]: one app event stream per browser (the _live-updates app-level
    /// action over the SSE endpoint). (Mirrors AppDto.liveUpdates.)</summary>
    public bool LiveUpdates { get; init; }

    /// <summary>[App(Presence)]: record pages tell who else has the same record open and who edits
    /// it (the _presence app-level action + PresenceChanged commands on the app event stream).
    /// EXPERIMENTAL. (Mirrors AppDto.presence.)</summary>
    public bool Presence { get; init; }

    /// <summary>[App(WebMcp)]: in a browser that implements WebMCP the page offers the browser's agent
    /// tools to read and operate the screen on display. (Mirrors AppDto.webMcp.)</summary>
    public bool WebMcp { get; init; }
    /// <summary>The caller's saved listing views are kept on the SERVER (the <c>_saved-views-*</c>
    /// app-level actions): the app keeps them there and the caller signed in. False = the renderer
    /// keeps them in the browser. EXPERIMENTAL.</summary>
    public bool SavedViewsOnServer { get; init; }

    /// <summary>The app has at least one offline dataset the caller may hold: a device may ask for
    /// its offline manifest (<c>_offline-manifest</c>) and keep working without connection on the
    /// screens it names. EXPERIMENTAL. (Mirrors AppDto.offline.)</summary>
    public bool Offline { get; init; }

    /// <summary>The signed-in user the header's user menu shows; null (omitted) for an anonymous
    /// caller. EXPERIMENTAL. (Mirrors AppDto.user.)</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public UserProfileDto? User { get; init; }

    /// <summary>[App(IdleTimeoutMinutes)]: the idle-session warning; null = off. (Mirrors
    /// AppDto.idleSession.)</summary>
    public IdleSessionDto? IdleSession { get; init; }

    /// <summary>[App(MobileQr=true)] — the "Open on mobile" header action (a QR code of the app for
    /// the generic Mateu mobile app). EXPERIMENTAL. (Mirrors AppDto.mobileQr.)</summary>
    public bool MobileQr { get; init; }

    /// <summary>The shell's presentation (mirrors io.mateu.dtos.AppDto.accentColor / askLabel /
    /// askIcon / logo / favicon / drawerClosed / noBreadcrumbs / style / cssClasses / fabs). AccentColor,
    /// Logo, Favicon, DrawerClosed, Style and CssClasses are declared below with the YAML shell's
    /// members (shared by both producers).</summary>
    public string? AskLabel { get; init; }
    public string? AskIcon { get; init; }
    public bool NoBreadcrumbs { get; init; }

    /// <summary>[App(BackLink = Parent)]: the route of the "← Parent" link (the nearest route above
    /// the app that resolves to a screen) and its label (that screen's title); null when there is no
    /// such route. (Mirrors io.mateu.dtos.AppDto.backRoute / backLabel.)</summary>
    public string? BackRoute { get; init; }
    public string? BackLabel { get; init; }

    /// <summary>App-level floating action buttons ([Fab] methods of the app class), stacked above
    /// the AI FAB on every screen (mirrors AppDto.fabs).</summary>
    public IReadOnlyList<FabDto> Fabs { get; init; } = [];

    /// <summary>The app-scope data source seeded by a route entry's <c>appData</c> — the shell
    /// fetches it once into the app-data store, shared across routes. Null when no route on this
    /// mount declares app data. (Mirrors io.mateu.dtos.AppDto.appDataSource.)</summary>
    public RestDataSourceDto? AppDataSource { get; init; }

    /// <summary>The capability tokens this app REQUIRES from its host renderer: the app-scoped
    /// features it actually declares (derived from this metadata, so the developer never re-states
    /// what the model already says) plus whatever [App(Requires = new[]{...})] adds. The host
    /// compares these against what it PROVIDES and reports the difference — compatibility by
    /// capability, not by version. Sorted + deduped so the wire is stable. (Mirrors
    /// io.mateu.dtos.AppDto.requiredCapabilities.)</summary>
    public IReadOnlyList<string> RequiredCapabilities { get; init; } = [];

    /// <summary>The UI language, a BCP 47 tag (ITranslator.Locale); null = let the browser decide.
    /// The web client sets it on &lt;html lang&gt; and draws its chrome in it. (Mirrors
    /// io.mateu.dtos.AppDto.locale.)</summary>
    public string? Locale { get; init; }

    /// <summary>The app's REST source catalogue: a surface referencing a source carries only its name
    /// (RestDataSourceDto.Ref), the endpoint travels once, here. Empty when the app declares no named
    /// source. (Mirrors io.mateu.dtos.AppDto.restSources.)</summary>
    public IReadOnlyList<RestSourceEntryDto> RestSources { get; init; } = [];

    /// <summary>The app's business-component catalogue, each composition already mapped to the wire,
    /// so a client-side expander can resolve a ComponentRef with no backend. (Mirrors
    /// io.mateu.dtos.AppDto.components.)</summary>
    public IReadOnlyList<ComponentEntryDto> Components { get; init; } = [];

    /// <summary>The app's ACTION catalogue (actions.yaml + IActionCatalogSupplier): named client-runnable
    /// actions, each flow lowered to Commands. A client resolves an id its owner (the page, the shell)
    /// does not declare against this list before a server dispatch. Empty when there is none.
    /// (Mirrors io.mateu.dtos.AppDto.actionCatalogue.)</summary>
    public IReadOnlyList<ActionDto> ActionCatalogue { get; init; } = [];

    /// <summary>True when the server runs in SAMPLE mode (<c>MATEU_SOURCES_MOCK=true</c> or the
    /// handler's MockSources option): REST sources carrying sample data answer with it on the
    /// proxied leg AND the direct one, so the client turns sample mode on. Null (omitted) otherwise —
    /// never silently in production. (Mirrors io.mateu.dtos.AppDto.mockSources.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public bool? MockSources { get; init; }

    /// <summary>True when live UI push is on (the MCP endpoint and its push switch): the UI opens its
    /// agent channel (the _agent-channel app-level action over the SSE endpoint) and shows "Connect
    /// AI". Null (omitted) otherwise. (Mirrors io.mateu.dtos.AppDto.agentPush.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public bool? AgentPush { get; init; }

    // ── What a YAML `type: AppShell` definition declares (Java's AppDto members of the same names);
    // each omitted when unset, so a class-declared app's wire is unchanged.

    /// <summary>The shell's FLOWS (<c>actions:</c> with <c>steps:</c>), each lowered to commands — a
    /// menu RuleLink with a RunAction rule runs one in the browser. (Java's AppDto.actions.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<ActionDto>? Actions { get; init; }

    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Logo { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Favicon { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Style { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? CssClasses { get; init; }
    /// <summary>Start with the drawer collapsed (Java's AppDto.drawerClosed).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool DrawerClosed { get; init; }
    /// <summary>The brand accent, a CSS colour (Java's AppDto.accentColor).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? AccentColor { get; init; }
    /// <summary>The app's default page width — fixed | fullWidth | edgeToEdge — for every page that
    /// declares none, before the renderer infers one; null = the inference decides (Java's
    /// AppDto.pageWidth, @App(pageWidth) / AppShell.pageWidth).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? PageWidth { get; init; }
    /// <summary>"compact" when every screen of the app is drawn condensed; null = the ordinary
    /// density (Java's AppDto.density, [App(Density)] / AppShell.density, 3.0.23).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Density { get; init; }
    /// <summary>The user's "Compact view" switch (Java's AppDto.densityToggle, 3.0.23).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool DensityToggle { get; init; }
    /// <summary>The assistant chat's MCP endpoint (Java's AppDto.mcpUrl).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? McpUrl { get; init; }
    /// <summary>The assistant chat's upload endpoint (Java's AppDto.uploadUrl).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? UploadUrl { get; init; }
    /// <summary>The notification inbox fed by REST sources (a YAML shell's <c>notifications:</c>).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public RestDataSourceDto? NotificationsSource { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public RestDataSourceDto? NotificationsReadSource { get; init; }
    /// <summary>The palette's entity search fed by a REST source (a YAML shell's <c>globalSearch:</c>).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public RestDataSourceDto? GlobalSearchSource { get; init; }
}

/// <summary>One named entry of the REST source catalogue as it travels to the renderer. Provenance is
/// "generate" | "existing" (never auto). (Mirrors io.mateu.dtos.RestSourceEntryDto.)</summary>
public record RestSourceEntryDto(
    string Name,
    RestDataSourceDto Source,
    IReadOnlyDictionary<string, string> Fields,
    string TotalPath,
    string Provenance,
    string Description,
    // The response sample, ONLY when the app runs in sample mode; omitted otherwise.
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    object? Sample = null);

/// <summary>One named business component with its resolved composition. (Mirrors
/// io.mateu.dtos.ComponentEntryDto.)</summary>
public record ComponentEntryDto(string Name, ComponentDto? Component);

/// <summary>An application-level context selector shown on the app header: fixes a value for
/// every screen (the active hotel, the company…). The picked value lives in the app state under
/// FieldName and travels with every request.</summary>
public record AppContextSelectorDto(string FieldName, string Label, IReadOnlyList<OptionDto> Options)
{
    /// <summary>Where the options come from when they are not static (a YAML shell's picker over a
    /// REST source). Omitted when null. (Java's AppContextSelectorDto.optionsSource.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public RestDataSourceDto? OptionsSource { get; init; }

    /// <summary>The option taken while the user has picked none. Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public object? DefaultValue { get; init; }
}

/// <summary>An app-wide keyboard shortcut / quick-launch code: Key and/or Code; it goes to Route or
/// runs the app-level ActionId. (Mirrors io.mateu.dtos.AppShortcutDto.)</summary>
public record AppShortcutDto(string? Key, string Label, string? Route, string? ActionId, string? Code);

/// <summary>A live value on the app header ("Business date: 12 Oct"), addressed by Id. (Mirrors
/// io.mateu.dtos.HeaderValueDto; also the data of an UpdateHeaderValue command.)</summary>
public record HeaderValueDto(string Id, string? Label, string? Value);

/// <summary>The idle-session warning. (Mirrors io.mateu.dtos.IdleSessionDto.)</summary>
public record IdleSessionDto(int TimeoutSeconds, int WarningSeconds, string SignOutUrl, string KeepAliveActionId);

/// <summary>An action button on the app header, next to the app-context selectors. An entry with
/// Children renders as a dropdown menu: only the children dispatch.</summary>
public record AppHeaderActionDto(
    string? ActionId, string Label, string? Icon, IReadOnlyList<AppHeaderActionDto>? Children)
{
    /// <summary>A route the button navigates to (a YAML shell's header action with <c>route:</c>),
    /// absolute like a menu route. Omitted when null. (Java's AppHeaderActionDto.route.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Route { get; init; }
    /// <summary>The heading of the section this entry belongs to inside its menu. Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Section { get; init; }
    /// <summary>Draws a separator before the entry. Omitted when false.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool SeparatorBefore { get; init; }
    /// <summary>Rendered disabled. Omitted when false.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Disabled { get; init; }
    /// <summary>The <c>${…}</c> text shown while the entry is disabled. Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? DisabledReason { get; init; }
    /// <summary>The <c>${…}</c> question asked before dispatching. Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Confirm { get; init; }
    /// <summary>An expression (scope appState, appData); falsy → disabled. Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? EnabledWhen { get; init; }
    /// <summary>An expression; falsy → not drawn. Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? VisibleWhen { get; init; }
}

public record MenuItemDto(string Label, string Route, string ServerSideType)
{
    public string ConsumedRoute { get; init; } = "";

    /// <summary>The leaf's route RELATIVE to the mount (the bare "/a"); <see cref="Route"/> is the
    /// mount-prefixed absolute route. (Mirrors io.mateu.dtos.MenuOptionDto.path.)</summary>
    public string? Path { get; init; }

    /// <summary>The mount base path this option lives under — carried on every leaf so the client
    /// can strip it back off. (Mirrors io.mateu.dtos.MenuOptionDto.uriPrefix.)</summary>
    public string? UriPrefix { get; init; }

    public string? ActionId { get; init; }
    public bool Separator { get; init; }
    public bool Visible { get; init; } = true;
    /// <summary>The option the request route names — a record master's open tab (mirrors
    /// io.mateu.dtos.MenuOptionDto.selected).</summary>
    public bool Selected { get; init; }
    public IReadOnlyList<MenuItemDto> Submenus { get; init; } = [];

    /// <summary>Federated entry ([RemoteMenu]): the frontend fetches the remote backend's menu
    /// from BaseUrl and mounts its views under this option.</summary>
    public bool Remote { get; init; }

    public string? BaseUrl { get; init; }

    /// <summary>Inline the remote entries at this level instead of nesting under Label.</summary>
    public bool Explode { get; init; }

    /// <summary>A remote section only: the route prefix the remote's screens live under, as far as
    /// the shell can tell before the remote answers — its own path, without the groups the shell
    /// nests it in. (Mirrors io.mateu.dtos.MenuOptionDto.routePrefix.)</summary>
    public string? RoutePrefix { get; init; }

    /// <summary>A remote section only: true when the shell DECLARED the label, which then wins over
    /// the one the remote answers with. (Mirrors io.mateu.dtos.MenuOptionDto.shellLabel.)</summary>
    public bool ShellLabel { get; init; }

    /// <summary>Client-side rules this menu entry RUNS when clicked instead of navigating — a menu
    /// method typed Rule / IReadOnlyList&lt;Rule&gt; is a rule leaf, not a route. Empty on a normal
    /// (navigating) entry. (Mirrors io.mateu.dtos.MenuOptionDto.rules / RuleLink.)</summary>
    public IReadOnlyList<RuleDto> Rules { get; init; } = [];

    /// <summary>The entry's icon (an icon name like "vaadin:calendar"); null for none. Shown on a
    /// card. (Mirrors io.mateu.dtos.MenuOptionDto.icon.)</summary>
    public string? Icon { get; init; }

    /// <summary>The entry's description — the text of a card. (Mirrors
    /// io.mateu.dtos.MenuOptionDto.description.)</summary>
    public string? Description { get; init; }

    /// <summary>A GROUP that opens as a panel of cards ("cards") instead of the usual list (null).
    /// Its entries are the cards; each entry's own Submenus are the card's actions. (Mirrors
    /// io.mateu.dtos.MenuOptionDto.display.)</summary>
    public string? Display { get; init; }

    /// <summary>The image of an entry shown as a card (a URL or a data URI); null for none.
    /// (Mirrors io.mateu.dtos.MenuOptionDto.image.)</summary>
    public string? Image { get; init; }
}
