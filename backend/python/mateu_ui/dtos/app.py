"""The app shell's metadata: menus, context selectors, header actions (Java's AppDto)."""

from __future__ import annotations

from typing import (
    Any,
    Literal,
    TYPE_CHECKING,
)

from pydantic import Field, model_serializer

from .base import Wire

if TYPE_CHECKING:
    from .fields import ComponentEntryRecord, RestDataSource, RestSourceEntryRecord
    from .records import (
        Action,
        Fab,
        MenuItem,
        Option,
    )


# ── Component metadata (discriminated on "type") ───────────────────────────────
class AppMetadata(Wire):
    type: Literal["App"] = "App"
    title: str
    variant: str
    menu: list["MenuItem"] = Field(default_factory=list)
    layout: str = "SINGLE_SLOT"
    #: App-level floating action buttons (``@fab`` methods of the app class), stacked above the AI
    #: FAB on every screen (mirrors AppDto.fabs).
    fabs: list["Fab"] = Field(default_factory=list)
    #: The app's own mount route (mirrors AppDto.route). A reflected (@Menu-field) app carries it;
    #: an AppSupplier shell that does not set one leaves it None.
    route: str | None = None
    home_route: str = ""
    home_consumed_route: str = ""
    #: The backend's public base URL — the shell loads its home content against it (mirrors
    #: AppDto.homeBaseUrl; without it the first auto-load fires page-relative).
    home_base_url: str = ""
    home_server_side_type: str = ""
    #: The uri prefix the home's content lives under (a remote section's path); None unless the
    #: shell names one (mirrors AppDto.homeUriPrefix).
    home_uri_prefix: str | None = None
    server_side_type: str = ""
    root_route: str = ""
    #: The number of menu options across the whole (flattened) menu tree (mirrors
    #: AppDto.totalMenuOptions).
    total_menu_options: int = 0
    subtitle: str | None = None
    login_url: str | None = None
    logout_url: str | None = None
    #: SSE chat endpoint (@ai); when set the renderer shows the floating AI chat.
    sse_url: str | None = None
    #: The text of the chat panel's Follow mode button (@ai(follow_label)); None = the renderer's
    #: own, in the user's language (mirrors AppDto.followLabel).
    follow_label: str | None = None
    #: The Follow mode button's text while it is on (@ai(following_label)); None = the renderer's
    #: own (mirrors AppDto.followingLabel).
    following_label: str | None = None
    #: Where the agent keeps the user's conversations (@ai(conversations), YAML ai.conversations);
    #: None = none: the chat panel offers no New conversation or History (mirrors
    #: AppDto.conversationsUrl).
    conversations_url: str | None = None
    context_selectors: list["AppContextSelector"] = Field(default_factory=list)
    #: Header action buttons next to the context selectors (the app class implements
    #: AppActionsSupplier); an entry with children renders as a dropdown.
    context_actions: list["AppHeaderAction"] = Field(default_factory=list)
    #: True when the app class implements NotificationsSupplier: the shell shows the inbox bell,
    #: whose panel fetches through the _notifications-list / _notifications-read app-level
    #: actions (mirrors AppDto.notificationsEnabled).
    notifications_enabled: bool = False
    #: True when the app class implements GlobalSearchSupplier: the command palette also
    #: searches ENTITIES through the _globalsearch app-level action (mirrors
    #: AppDto.globalSearchEnabled).
    global_search_enabled: bool = False
    #: @app(command_center=True): the always-present command-center FAB + full-screen palette
    #: (the Ask-Oracle pattern). Implied by chromeless. Mirrors AppDto.commandCenterEnabled.
    command_center_enabled: bool = False
    #: @app(chromeless=True): drop the nav chrome; the command center is the only navigation
    #: (implies command_center_enabled). Mirrors AppDto.chromeless.
    chromeless: bool = False
    #: @app(access_keys=True): keyboard access-keys mode — holding Alt shows a key next to every
    #: visible button and tab and Alt+key activates it. Mirrors AppDto.accessKeys.
    access_keys: bool = False
    #: @app(theme_toggle=True): a light/dark switch on the app header. Mirrors AppDto.themeToggle.
    theme_toggle: bool = False
    #: @app(default_color_scheme=...): the scheme the app opens in until the user flips the theme
    #: toggle — "light" / "dark"; None = follow the device. Mirrors AppDto.defaultColorScheme.
    default_color_scheme: str | None = None
    #: @app(mobile_qr=True) (experimental): the "Open on mobile" header action — a dialog with the
    #: QR that adds this UI to the Mateu mobile app. Mirrors AppDto.mobileQr.
    mobile_qr: bool = False
    #: @app(accent_color=...): the app's brand colour (a CSS colour) — the native apps derive
    #: their theme from it (mirrors AppDto.accentColor). None = the renderer's.
    accent_color: str | None = None
    #: @app(page_width=...) / a YAML shell's ``pageWidth:``: the width (fixed | fullWidth |
    #: edgeToEdge) of every page that declares none, before the renderer infers one (mirrors
    #: AppDto.pageWidth). None = the inference decides.
    page_width: str | None = None
    #: @app(density=Density.COMPACT) / a shell's ``density:``: "compact" condenses every screen of
    #: the app; None = the ordinary density (mirrors AppDto.density, since 3.0.23).
    density: str | None = None
    #: @app(density_toggle=True): the user's "Compact view" switch (mirrors AppDto.densityToggle).
    density_toggle: bool = False
    #: @app(ask_label=..., ask_icon=...): the text / icon of the AI "ask" entry (mirrors
    #: AppDto.askLabel / askIcon). None = the renderer's own.
    ask_label: str | None = None
    ask_icon: str | None = None
    #: The pages inside this app show no breadcrumb trail — ``@app(back_link=BackLink.PARENT)`` or a
    #: YAML shell's ``backLink: PARENT`` (mirrors AppDto.noBreadcrumbs).
    no_breadcrumbs: bool = False
    #: ``@app(back_link=BackLink.PARENT)``: the route of the "← Parent" link (the nearest route above
    #: the app that resolves to a screen) and its label (that screen's title); None when there is
    #: no such route (mirrors AppDto.backRoute / backLabel).
    back_route: str | None = None
    back_label: str | None = None
    #: A route may seed APP-SCOPE data by referencing a named source (routes.yaml ``appData``):
    #: the shell fetches it once into the app-data store (mirrors AppDto.appDataSource). None when
    #: no route under the mount declares one.
    app_data_source: "RestDataSource | None" = None
    #: The capability tokens this app REQUIRES from its host renderer — the app-scoped features it
    #: declares (derived from this metadata) plus whatever ``@app(requires=[...])`` adds. The host
    #: compares them against what it PROVIDES and reports the difference: compatibility by
    #: capability, not by version. Sorted + deduped (mirrors AppDto.requiredCapabilities).
    required_capabilities: list[str] = Field(default_factory=list)
    #: The UI language, a BCP 47 tag (``Translator.locale()``); None = let the browser decide. The
    #: web client sets it on ``<html lang>`` and draws its chrome in it (mirrors AppDto.locale).
    locale: str | None = None
    #: The app's REST source catalogue (named endpoints surfaces reference by ``ref``), shipped
    #: once on the app metadata rather than on every response (mirrors AppDto.restSources).
    rest_sources: list["RestSourceEntryRecord"] = Field(default_factory=list)
    #: The business-component catalogue (name → resolved composition), so a ComponentRef can be
    #: resolved by a renderer / the client-side expander with no backend (mirrors
    #: AppDto.components).
    components: list["ComponentEntryRecord"] = Field(default_factory=list)
    #: The app's ACTION catalogue (actions.yaml + ActionCatalogSupplier): named client-runnable
    #: actions, each flow lowered to ``commands``. A client resolves an id its owner does not declare
    #: against this list before a server dispatch (mirrors AppDto.actionCatalogue).
    action_catalogue: list["Action"] = Field(default_factory=list)
    #: True when the server runs in SAMPLE mode (``MATEU_SOURCES_MOCK=true``): the client switches
    #: its sample mode on, so the direct leg answers sampled sources with their samples too. None
    #: (absent) otherwise (mirrors AppDto.mockSources).
    mock_sources: bool | None = None
    #: App-wide keyboard shortcuts and quick-launch codes (``@app_shortcut``; mirrors
    #: AppDto.shortcuts).
    shortcuts: list["AppShortcut"] = Field(default_factory=list)
    #: Live values on the header (``HeaderValuesSupplier``), changed by the UpdateHeaderValue
    #: command (mirrors AppDto.headerValues).
    header_values: list["HeaderValue"] = Field(default_factory=list)
    #: @app(live_updates=True): the browser keeps one app event stream (``_live-updates`` over
    #: the SSE endpoint) for header-value changes (mirrors AppDto.liveUpdates).
    live_updates: bool = False
    #: @app(presence=True): record pages tell who else has the same record open and who edits it
    #: (the ``_presence`` app-level action + PresenceChanged commands on the app event stream;
    #: EXPERIMENTAL — mirrors AppDto.presence).
    presence: bool = False
    #: @app(web_mcp=True): in a browser that implements WebMCP the page offers the browser's agent
    #: tools to read and operate the screen on display (EXPERIMENTAL — mirrors AppDto.webMcp).
    web_mcp: bool = False
    #: the caller's saved listing views are kept on the SERVER (the ``_saved-views-*`` app-level
    #: actions): the app keeps them there and the caller signed in; False = in the browser.
    #: EXPERIMENTAL — mirrors AppDto.savedViewsOnServer.
    saved_views_on_server: bool = False
    #: The app has at least one offline dataset the caller may hold: the device downloads it and
    #: works without a connection (``_offline-*`` app-level actions; EXPERIMENTAL — mirrors
    #: AppDto.offline).
    offline: bool = False
    #: The signed-in user the header's user menu shows; None — OMITTED from the JSON, as Java/.NET
    #: do — for an anonymous caller (EXPERIMENTAL — mirrors AppDto.user).
    user: "UserProfileRecord | None" = None
    #: @app(os_notifications=True): the app opts in to OS-level notifications (a new inbox entry, a
    #: background task that finished, while the app is not in front; EXPERIMENTAL — mirrors
    #: AppDto.osNotifications).
    os_notifications: bool = False
    #: @app(idle_timeout_minutes=...): the idle-session warning; None = off (mirrors
    #: AppDto.idleSession).
    idle_session: "IdleSession | None" = None
    #: Live UI push is on (``add_mateu(..., mcp=True, mcp_push=True)``): the UI opens its agent
    #: channel (``_agent-channel`` over the SSE endpoint) and shows "Connect AI" (mirrors
    #: AppDto.agentPush; conformance/mcp/README.md "Live UI push").
    agent_push: bool = False
    #: Remote push is on: os_notifications AND the server sends pushes (``add_mateu(push_sender=…)``
    #: or Mateu's Expo sender) — the phone app registers its token with ``_push-register``
    #: (EXPERIMENTAL; mirrors AppDto.pushNotifications).
    push_notifications: bool = False
    # ── What a data-authored shell (a ``type: AppShell`` definition) also carries (AppDto) ──
    logo: str | None = None
    favicon: str | None = None
    drawer_closed: bool = False
    style: str | None = None
    css_classes: str | None = None
    #: (accent_color — the brand accent — is declared above with @app(accent_color=...); a YAML
    #: shell sets the same member.)
    #: The AI assistant's MCP endpoint and upload url (``ai: {mcp, upload}``; AppDto.mcpUrl/uploadUrl).
    mcp_url: str | None = None
    upload_url: str | None = None
    #: The shell's own FLOWS (``actions:`` with ``steps:``), each lowered to ``commands``: a menu
    #: rule leaf running one of them runs it in the browser (AppDto.actions).
    actions: list["Action"] = Field(default_factory=list)
    #: The notification inbox and the palette search fed by REST sources (AppDto
    #: notificationsSource / notificationsReadSource / globalSearchSource).
    notifications_source: "RestDataSource | None" = None
    notifications_read_source: "RestDataSource | None" = None
    global_search_source: "RestDataSource | None" = None

    @model_serializer(mode="wrap")
    def _omit_anonymous_user(self, handler):
        data = handler(self)
        if isinstance(data, dict) and data.get("user", 0) is None:
            del data["user"]
        return data


class UserProfileRecord(Wire):
    """The signed-in user the app's header shows in its user menu: the name, and when known the
    e-mail and an http(s) picture URL (initials are drawn without one). Display only. ``email`` /
    ``picture`` are OMITTED from the JSON when absent (mirrors ``UserProfileDto``; EXPERIMENTAL)."""

    name: str
    email: str | None = None
    picture: str | None = None

    @model_serializer(mode="wrap")
    def _omit_absent(self, handler):
        data = handler(self)
        if isinstance(data, dict):
            for key in ("email", "picture"):
                if key in data and data[key] is None:
                    del data[key]
        return data


class AppContextSelector(Wire):
    """An application-level context selector shown on the app header: fixes a value for every
    screen (the active hotel, the company…). The picked value lives in the app state under
    field_name and travels with every request."""

    field_name: str
    label: str
    options: list["Option"] = Field(default_factory=list)
    #: Where the options come from instead (a data-authored shell's ``optionsSource:``): a REST
    #: source the browser fetches (AppContextSelectorDto.optionsSource).
    options_source: "RestDataSource | None" = None
    #: The option taken while the user has picked none; OMITTED when none.
    default_value: Any | None = None

    @model_serializer(mode="wrap")
    def _omit_no_default(self, handler):
        data = handler(self)
        if isinstance(data, dict):
            for key in ("defaultValue", "default_value"):
                if key in data and data[key] is None:
                    del data[key]
        return data


class AppHeaderAction(Wire):
    """An action button on the app header, next to the app-context selectors. An entry with
    children renders as a dropdown menu: only the children dispatch."""

    action_id: str | None = None
    label: str = ""
    icon: str | None = None
    children: list["AppHeaderAction"] | None = None
    #: Where the button navigates inside the app (a data-authored shell); None runs action_id.
    route: str | None = None
    #: The heading of the section the entry belongs to inside its menu.
    section: str | None = None
    #: Draws a separator before the entry inside its menu.
    separator_before: bool = False
    #: Shown but inert.
    disabled: bool = False
    #: ``${…}`` text shown while disabled.
    disabled_reason: str | None = None
    #: ``${…}`` question asked before dispatching.
    confirm: str | None = None
    #: Client expression (scope appState, appData; state = {}, selection = []): falsy → disabled.
    enabled_when: str | None = None
    #: Client expression: falsy → not drawn.
    visible_when: str | None = None


class AppShortcut(Wire):
    """An app-wide keyboard shortcut / quick-launch code (mirrors ``AppShortcutDto``)."""

    key: str | None = None
    label: str = ""
    route: str | None = None
    action_id: str | None = None
    code: str | None = None


class HeaderValue(Wire):
    """A live value on the app header, addressed by ``id`` (mirrors ``HeaderValueDto``)."""

    id: str
    label: str | None = None
    value: str | None = None


class IdleSession(Wire):
    """The idle-session warning (mirrors ``IdleSessionDto``)."""

    timeout_seconds: int
    warning_seconds: int
    sign_out_url: str | None = None
    keep_alive_action_id: str | None = None
