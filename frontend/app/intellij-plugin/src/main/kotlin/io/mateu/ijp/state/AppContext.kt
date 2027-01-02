package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.api.bool
import io.mateu.ijp.api.text
import io.mateu.ijp.ui.ComponentRenderer
import java.awt.BorderLayout
import javax.swing.BoxLayout
import javax.swing.JComponent
import javax.swing.JLabel
import javax.swing.JOptionPane
import javax.swing.JPanel
import javax.swing.SwingUtilities
import io.mateu.ijp.ui.plain

/**
 * Per-view session/navigation state and the UIIncrement applier — the Swing port of the JavaFX
 * `AppContext`. Keeps the imperative model intact: a [registry] of slot panels mutated in place, a
 * [dataHandlers] map for data-only fragments, `currentRoute`/`componentState`/… nav context, and
 * `applyIncrement` → fragments/messages/commands/appState. Only the widget layer and threading
 * change (Swing components + [SwingUtilities.invokeLater] + [AppSession.executor]).
 */
class AppContext(val session: AppSession) {

    val apiClient get() = session.apiClient
    val appState get() = session.appState
    val mapper get() = session.mapper

    /** The default slot this context renders into (the app shell's `ux_main` content area). */
    var contentPane: JComponent? = null

    var currentRoute: String = ""

    /**
     * The `route` scope of the view on display: the path parameters of every level of its route,
     * which the server sends in the view fragment's data (`_routeParams`, Java RouteParamsData).
     * Expressions read it as `${'$'}{route.customerId}`; replaced by every fragment that draws a view.
     */
    var routeScope: Map<String, Any?> = emptyMap()

    /**
     * The trail of the view on display: one `{route, label?, kind}` per level of the path navigated
     * (`_trail` in the view fragment's data, Java RouteTrail); drawn as the page's breadcrumb by
     * [io.mateu.ijp.ui.PageChrome]. Replaced by every fragment that draws a view.
     */
    var trail: JsonNode? = null
    var currentConsumedRoute: String = ""
    var currentServerSideType: String = ""

    /**
     * The CRUD mediator's internal route currently rendered in this context (e.g. "list",
     * "0001/view"), seeded from the `_route` a content fragment carries. A state-only fragment whose
     * `_route` matches it is a stay-in-place response (e.g. a row action's "/list" + re-search) —
     * the web mediator only remounts on a route CHANGE, so neither do we.
     */
    private var currentInnerRoute: String? = null
    var currentComponentId: String = "ux_main"
    var currentComponentState: MutableMap<String, Any?> = HashMap()

    /** Fired once, with `isCrud`, when this view's first real content is rendered (host placement hook). */
    var onFirstContent: ((Boolean) -> Unit)? = null
    private var firstContentFired = false

    /**
     * When set (on a CRUD listing context), a row-detail / new / edit navigation opens in a NEW
     * editor tab through this opener instead of re-rendering this context's slot in place — so the
     * listing stays put in the bottom tool window. Args: (label, route, consumedRoute, serverSideType).
     */
    var detailOpener: ((String, String, String, String) -> Unit)? = null

    /** When true, load/action failures are logged instead of shown in a dialog (used by embedded islands). */
    var silentErrors = false

    /**
     * The `MicroFrontend.chrome` this context is embedded with (NONE / COMPACT / PAGE), null for a
     * page of its own: sent on every request (the remote then sends no window commands), and its
     * OWN page header follows it ([EmbeddedChrome]).
     */
    var embeddedChrome: String? = null

    /**
     * Where a failing ISLAND says so: an embedded app whose backend is down used to stay an empty
     * box, the failure only in the log ("Navigation failed: null"). Set by the island's creator.
     */
    var onIslandFailure: ((String) -> Unit)? = null

    /** An island that embeds a whole app (a micro frontend, an app preview): an App shell answered
     *  here is drawn as its navigator AND its screens ([io.mateu.ijp.ui.EmbeddedAppContent]). */
    var embedsApps = false

    /**
     * The screen an AGENT wrote (the shell's `__preview__` of its YAML, and the islands in it): the
     * base urls it names are the agent's, so they declare no remote ([io.mateu.ijp.ui.declareRemotes]).
     */
    var agentAuthored = false

    /** Loads the screen this context shows again (an embedded app's context selector changed). */
    fun reload() = navigate(currentRoute, currentConsumedRoute, navigationServerSideType.ifBlank { null }, "")

    /** True only on the navigator's context (the app shell) — its App feeds the IDE menu bar/title;
     *  mediator Apps rendered inside views must not. */
    var appShell = false

    // ── unsaved-changes tracking (@ConfirmOnNavigationIfDirty) ────────────────────────
    /** Whether the currently-loaded component asked for the dirty guard (wire flag). */
    var trackDirty = false
        private set

    /** True when the user changed a tracked form and hasn't saved (drives the tab's modified dot). */
    var dirty = false
        private set

    /** Fired on dirty transitions so the host can refresh its modified marker. */
    var onDirtyChanged: ((Boolean) -> Unit)? = null

    fun setDirtyState(value: Boolean) {
        if (dirty == value) return
        dirty = value
        onDirtyChanged?.invoke(value)
    }

    /** Field editors funnel user edits here: writes the state AND flips the dirty flag when tracked. */
    fun putState(fieldId: String, value: Any?) {
        // what the server said of it is about the value it had
        if (currentComponentState[fieldId] != value && refusedFields.remove(fieldId)) {
            currentFieldErrors.remove(fieldId)
            rerenderCurrentForm()
        }
        currentComponentState[fieldId] = value
        markUserEdit()
        refreshLiveLabels()
        refreshLiveActions()
        // Rules react to edits (conditional visibility/disabling); re-render only on real changes.
        if (applyRules()) rerenderCurrentForm()
        // @AutoSave: fire the configured action once the user has been idle for the debounce window.
        autoSaveActionId?.let { actionId ->
            autoSaveTimer?.stop()
            autoSaveTimer = javax.swing.Timer(autoSaveDebounceMillis) {
                runAction(actionId, null, silent = true)
            }.apply { isRepeats = false; start() }
        }
    }

    private var autoSaveDebounceMillis = 800

    /**
     * Buttons whose label is a `${…}` template ("Charge ${state.nights} nights"): re-interpolated on
     * every edit, as the web re-renders them. Weakly held — a re-rendered screen drops its buttons.
     */
    private val liveLabels = ArrayList<java.lang.ref.WeakReference<javax.swing.AbstractButton>>()

    fun registerLiveLabel(button: javax.swing.AbstractButton) {
        liveLabels.removeAll { it.get() == null }
        liveLabels.add(java.lang.ref.WeakReference(button))
    }

    /**
     * Controls drawn from an action tree (design/backoffice-components.md §B): their `visibleWhen` /
     * `enabledWhen` / `disabledReason` follow the state as the user edits and selects rows, like the
     * web's re-render. Each entry re-evaluates itself; weakly held — a re-rendered screen drops them.
     */
    private val liveActions = ArrayList<java.lang.ref.WeakReference<javax.swing.JComponent>>()

    /** Client property of a live action control holding its refresh. */
    private val LIVE_ACTION_REFRESH = "mateu.liveActionRefresh"

    fun registerLiveAction(component: javax.swing.JComponent, refresh: () -> Unit) {
        component.putClientProperty(LIVE_ACTION_REFRESH, refresh)
        liveActions.removeAll { it.get() == null }
        liveActions.add(java.lang.ref.WeakReference(component))
        refresh()
    }

    /** Re-evaluates every live action control (an edit, a selection change). */
    fun refreshLiveActions() {
        if (liveActions.isEmpty()) return
        liveActions.removeAll { ref ->
            val c = ref.get() ?: return@removeAll true
            @Suppress("UNCHECKED_CAST")
            val refresh = c.getClientProperty(LIVE_ACTION_REFRESH) as? () -> Unit ?: return@removeAll true
            refresh()
            false
        }
    }

    /**
     * What an action's expressions see right now (§B scope): the screen's live state, the app
     * state and the selected rows — those of [listingId] when the button belongs to a listing.
     */
    fun actionScope(listingId: String? = null, data: Any? = null): io.mateu.ijp.ui.ActionTree.Scope =
        io.mateu.ijp.ui.ActionTree.Scope(
            state = currentComponentState,
            data = data,
            appState = appState,
            selection = io.mateu.ijp.ui.ActionTree.selectionOf(currentComponentState, listingId),
        )

    private fun refreshLiveLabels() {
        if (liveLabels.isEmpty()) return
        val exprCtx = io.mateu.ijp.ui.PageChrome.exprContext(this, null)
        liveLabels.removeAll { ref ->
            val button = ref.get() ?: return@removeAll true
            val template = button.getClientProperty(io.mateu.ijp.ui.LABEL_TEMPLATE) as? String ?: return@removeAll true
            val label = io.mateu.ijp.state.Expressions.interpolate(template, exprCtx)
            // a busy button keeps its busy face: the new label is what it gets back when the run ends
            if (!io.mateu.ijp.ui.BusyButtons.deferLabel(button, io.mateu.ijp.ui.plain(label), label)) {
                button.text = io.mateu.ijp.ui.plain(label)
                button.accessibleContext.accessibleName = label
            }
            false
        }
    }

    /**
     * Evaluates the component's rules against the live state (same semantics as the web's
     * applyRules, minus the DOM-bound actions). Returns true when state values or field
     * attributes changed and the form should re-render.
     */
    fun applyRules(): Boolean {
        val rules = screen.rules ?: return false
        return ClientRules.apply(rules, currentComponentState, appState, fieldAttributes) { actionId ->
            runAction(actionId, null, silent = true)
        }
    }

    /** A user edit that mutates state in place (e.g. editable-grid rows) — just flips the flag. */
    fun markUserEdit() {
        if (trackDirty) setDirtyState(true)
        // an island that takes part in its host's save: its edits are the PAGE's unsaved changes
        if (hostSaveKey != null) host?.markUserEdit()
    }

    // ── record editing across levels (design A2/A5) ──────────────────────────────────
    /** The key this island's state is posted under in its host's save (`_hostSave`), null otherwise. */
    var hostSaveKey: String? = null

    /** The state this context's NEXT load carries (an island's initialData: a level starts where the host is). */
    var pendingInitialState: Map<String, Any?>? = null

    /** Actions this context handles itself, never sent (a bound overlay's Apply / Cancel): true = claimed. */
    var localAction: ((String) -> Boolean)? = null

    /** This context has drawn what it loaded (a lazy island never shown has not). */
    private var loadedOnce = false

    /**
     * The islands inside this view taking part in its save that have been LOADED, at any depth (a
     * level inside a level is still keyed by its path in THIS host's state).
     */
    internal fun loadedHostSaveIslands(): List<HostSaveIslands.Loaded> {
        val out = ArrayList<HostSaveIslands.Loaded>()
        fun walk(ctx: AppContext) {
            for (island in ctx.islands) {
                val c = island.context
                val key = c.hostSaveKey ?: (c.currentComponentState[HostSaveIslands.MARKER] as? String)
                    ?: (c.currentComponentState[HostSaveIslands.MARKER] as? JsonNode)?.takeIf { it.isTextual }?.asText()
                if (key != null && !c.disposed && c.loadedOnce) out += HostSaveIslands.Loaded(key, HashMap(c.currentComponentState))
                walk(c)
            }
        }
        walk(this)
        return out
    }

    /**
     * True when the host renders this view's toolbar natively (an ActionToolbar in the editor-tab
     * header, or the bottom tool window's title actions) — the desktop-idiomatic spot for view
     * actions. Page/Crud toolbar buttons then publish into [viewActions] via [publishToolbar]
     * instead of rendering as inline Swing buttons. Embedded islands keep it false (inline).
     */
    var nativeToolbarHost = false

    /** The current view's toolbar buttons, refreshed on every top-level render (host reads it live). */
    val viewActions: MutableList<ToolbarSpec> = ArrayList()

    /** Fired after [viewActions] changes so the host can nudge its toolbar to refresh. */
    var onViewActionsChanged: (() -> Unit)? = null

    /**
     * Where THIS view's `SetWindowTitle` goes (its editor-tab / tool-window-tab title). Unset →
     * falls back to the session-wide consumer (the navigator's tool window). Hosts that mount after
     * the first load read [lastWindowTitle] on attach.
     */
    var titleConsumer: ((String) -> Unit)? = null

    /** Latest `SetWindowTitle` seen by this context (views usually receive it on first load). */
    var lastWindowTitle: String? = null
        private set

    fun setWindowTitle(title: String) {
        lastWindowTitle = title
        val consumer = titleConsumer
        if (consumer != null) SwingUtilities.invokeLater { consumer(title) }
        else session.setWindowTitle(title)
    }

    /** Claim [buttons] for the native host toolbar; false → the renderer keeps them inline. */
    fun publishToolbar(buttons: List<JsonNode>, listingId: String? = null): Boolean {
        if (!nativeToolbarHost) return false
        val specs = ToolbarSpecs.of(buttons, listingId) { jsonToParams(it) }
        // Idempotent: an in-place re-render of the same view (state-only update, validation error)
        // republishes the same buttons — replace, don't accumulate.
        viewActions.removeAll(specs)
        viewActions.addAll(specs)
        onViewActionsChanged?.invoke()
        return true
    }

    /** What the currently-loaded server-side component declares (actions, flags, validations, rules). */
    private var screen: ScreenDeclarations = ScreenDeclarations.NONE

    /** The wire of the component [screen] was read from: what its actions and records are called. */
    private var screenTree: JsonNode? = null

    /** Nesting of flows applied client-side, bounded so a flow running itself cannot loop. */
    private var flowDepth = 0

    /** A wire `parameters` object node → a plain map (empty when absent / not an object). */
    @Suppress("UNCHECKED_CAST")
    fun jsonToParams(node: JsonNode?): Map<String, Any?> =
        if (node != null && node.isObject) mapper.convertValue(node, Map::class.java) as Map<String, Any?>
        else emptyMap()

    /** Inline field validation errors (fieldId → message), consumed by the form field renderer. */
    val currentFieldErrors: MutableMap<String, String> = HashMap()

    /** Rule-driven field attribute overrides (SetAttributeValue): fieldId → {hidden, disabled, …}. */
    val fieldAttributes: MutableMap<String, MutableMap<String, Any?>> = HashMap()

    /** Action-returned banners (UIIncrementDto.banners) — cleared when a new component loads. */
    val actionBanners: MutableList<JsonNode> = ArrayList()

    /** @Emits name stamped as __source on dispatched events. */
    private var emitsName = ""

    /** @AutoSave: debounced action fired after edits. */
    private var autoSaveActionId: String? = null
    private var autoSaveTimer: javax.swing.Timer? = null

    /** Periodic refresh: timed OnLoad + OnSuccess triggers, tied to the screen (generation). */
    private val polling = PollingScheduler(
        runner = { actionId, _ ->
            // Like every trigger, silent (a failure logs, never a dialog); runAction shows no busy
            // indicator, so `background` needs no extra handling here.
            if (actionId == "search") seedSearchState()
            runAction(actionId, null, silent = true)
        },
        conditionHolds = { Conditions.holds(it, currentComponentState, appState) },
    )

    /** Set by navigations: the next ServerSide render is a NEW screen even if it looks the same. */
    private var freshScreen = true

    /** The view was closed: pending periodic refreshes, event subscriptions and its islands die with it. */
    fun dispose() {
        if (disposed) return
        disposed = true
        flowSeat.closed = true
        flowSeat.cancelWaiting()
        polling.stop()
        autoSaveTimer?.stop()
        session.unsubscribeAll(this)
        if (session.activeView === this) session.activeView = null
        islands.toList().forEach { it.context.dispose() }
        islands.clear()
        host?.session?.forgetIsland(this)
        if (ownsSession) session.dispose()
    }

    private var disposed = false

    /** The view was closed ([dispose]): it loads nothing any more. */
    val isDisposed: Boolean get() = disposed

    /** An embedded island this view rendered, and the panel it fills. */
    private class Island(val context: AppContext, val slot: JComponent)

    private val islands = ArrayList<Island>()

    /** The view that rendered this one as an island (null for a top-level view). */
    private var host: AppContext? = null

    /** This view has a session of its own (another origin's), which ends with it. */
    var ownsSession: Boolean = false

    /**
     * [island] was rendered inside [slot]: it ends when [slot] is rendered over, when this view goes
     * and with the session. Without this, each re-render of the host adds another island whose polling
     * goes on for ever.
     */
    fun adoptIsland(island: AppContext, slot: JComponent) {
        island.host = this
        islands += Island(island, slot)
        session.rememberIsland(island)
    }

    /** What [root] holds is about to be replaced: the islands rendered in it end. */
    internal fun retireIslandsUnder(root: JComponent) {
        val gone = islands.filter { SwingUtilities.isDescendingFrom(it.slot, root) }
        islands.removeAll(gone.toSet())
        gone.forEach { it.context.dispose() }
    }

    /** The sessions of the islands this view has rendered and not retired (test hook). */
    internal val islandSessions: List<AppSession> get() = islands.map { it.context.session }

    /** The last component rendered into this view's content slot — what the assistant is told is on screen. */
    var lastContent: JsonNode? = null
        private set
    private var currentFormChildren: JsonNode? = null
    private var currentFormContainer: JComponent? = null

    // CRUD orchestrator/mediator owning the current area, for action bubbling.
    private var orchestratorServerSideType: String = ""
    private var orchestratorComponentRoute: String = ""

    // The serverSideType this view was NAVIGATED with (for a crud detail: the orchestrator, e.g.
    // Products) — the inner fragment then loads its own sst (e.g. Product), but actions the inner
    // view doesn't own (edit/new/cancel-view/save…) must bubble back to the navigation target,
    // like the web's DOM bubbling up to the mediator's component.
    private var navigationServerSideType: String = ""

    private val registry: MutableMap<String, JComponent> = HashMap()
    private val dataHandlers: MutableMap<String, (JsonNode) -> Unit> = HashMap()

    /** The plain island whose body is being rendered (its listing registers its data under its id). */
    var currentIslandId: String? = null

    // ── slot helpers ────────────────────────────────────────────────────────────────
    /**
     * A slot panel. A single child fills the slot (BorderLayout.CENTER) so tables/forms expand to
     * the viewport; multiple children stack vertically.
     */
    fun newSlot(): JPanel = JPanel(BorderLayout())

    private fun fill(target: JComponent, node: JComponent, add: Boolean) {
        if (add) {
            // Append: convert to a vertical stack, preserving what's already there.
            val existing = target.components.toList()
            target.removeAll()
            target.layout = io.mateu.ijp.ui.StackLayout()
            for (c in existing) target.add(c)
            node.alignmentX = java.awt.Component.LEFT_ALIGNMENT
            target.add(node)
        } else {
            retireIslandsUnder(target)
            target.removeAll()
            target.layout = BorderLayout()
            target.add(node, BorderLayout.CENTER)
        }
        // Content that arrives AFTER the page was stacked (an island's load, a re-render) is taller
        // than the placeholder whose height every stacked ancestor froze: re-grow them, or the
        // block is cut at the old height (the front-office record's Operaciones panel).
        io.mateu.ijp.ui.regrowStacked(target)
        refreshAccessKeys(target)
    }

    /** `@App(accessKeys = true)`: re-assign the screen's Alt+letter mnemonics after a (re)render. */
    private fun refreshAccessKeys(slot: JComponent) {
        if (session.accessKeys) io.mateu.ijp.ui.AccessKeys.scheduleRefresh(contentPane ?: slot)
    }

    /** Render [children] into [container]: one child fills (BorderLayout), several stack vertically. */
    private fun putChildren(container: JComponent, renderer: ComponentRenderer, children: JsonNode, state: JsonNode, data: JsonNode) {
        retireIslandsUnder(container)
        container.removeAll()
        val list = if (children.isArray) children.toList() else emptyList()
        if (list.size == 1) {
            container.layout = BorderLayout()
            container.add(renderer.render(list[0], state, data), BorderLayout.CENTER)
        } else {
            container.layout = io.mateu.ijp.ui.StackLayout()
            for (child in list) {
                val c = renderer.render(child, state, data)
                c.alignmentX = java.awt.Component.LEFT_ALIGNMENT
                container.add(c)
            }
        }
        container.revalidate()
        container.repaint()
        refreshAccessKeys(container)
    }

    fun registerComponent(id: String?, pane: JComponent) {
        if (!id.isNullOrBlank()) registry[id] = pane
    }

    /** Listing id → the last page a listing of this view painted (read by the desktop MCP server). */
    val listingPages: MutableMap<String, JsonNode> = java.util.concurrent.ConcurrentHashMap()

    fun noteListingPage(listingId: String, envelope: JsonNode) {
        listingPages[listingId.ifBlank { "crud" }] = envelope
    }

    fun registerDataHandler(id: String?, handler: (JsonNode) -> Unit) {
        if (!id.isNullOrBlank()) dataHandlers[id] = handler
    }

    /** Field-scoped data (lookup `search-<field>` results arrive as `{ <fieldId>: page }`). */
    private val fieldDataHandlers: MutableMap<String, (JsonNode) -> Unit> = HashMap()

    fun registerFieldDataHandler(fieldId: String, handler: (JsonNode) -> Unit) {
        if (fieldId.isNotBlank()) fieldDataHandlers[fieldId] = handler
    }

    fun unregisterFieldDataHandler(fieldId: String) {
        fieldDataHandlers.remove(fieldId)
    }

    // ── navigation / actions ─────────────────────────────────────────────────────────
    /** [intercept] sees the answer first: returning true means it took the answer elsewhere, and
     *  nothing is painted here (the app root of a UI with no shell opens in an editor tab). */
    fun initialLoad(route: String?, intercept: ((JsonNode) -> Boolean)? = null) {
        background(
            work = { apiClient.initialLoad(route, appState) },
            onOk = { increment ->
                if (intercept?.invoke(increment) == true) return@background
                currentRoute = route ?: ""
                freshScreen = true
                applyIncrement(increment)
            },
            // a 401 already asked the user to sign in (MateuAuthService): a second balloon says less
            onErr = { if (it !is io.mateu.ijp.api.UnauthorizedException || it is io.mateu.ijp.api.PersonChangedException) showError("Load failed: ${it.message}") },
        )
    }

    fun navigate(route: String?, consumedRoute: String?, serverSideType: String?, actionId: String?) {
        if (disposed) return
        val target = contentPane ?: return
        // the user left the screen: what its flows waited for no longer matters
        flowSeat.screen++
        flowSeat.cancelWaiting()
        val loading = loadingLabel()
        fill(target, loading, add = false)
        // an island's first load carries its initialData (the level's current values, its markers)
        val seed = pendingInitialState?.takeIf { it.isNotEmpty() && actionId.isNullOrBlank() }
        pendingInitialState = null
        background(
            work = {
                if (seed != null) {
                    apiClient.runAction(
                        route, consumedRoute?.ifBlank { null } ?: "_empty", "", serverSideType,
                        currentComponentId, seed, appState, emptyMap(), embeddedChrome,
                    )
                } else if (!actionId.isNullOrBlank()) {
                    apiClient.runAction(
                        route, consumedRoute ?: "", actionId, serverSideType,
                        currentComponentId, currentComponentState, appState, emptyMap(), embeddedChrome,
                    )
                } else {
                    apiClient.navigate(route, consumedRoute, serverSideType, appState, embeddedChrome)
                }
            },
            onOk = { increment ->
                // the screen the user is on, for the assistant's context (views only, not the navigator)
                if (!appShell) session.activeView = this
                currentRoute = route ?: ""
                currentConsumedRoute = consumedRoute ?: ""
                currentServerSideType = serverSideType ?: ""
                navigationServerSideType = serverSideType ?: ""
                currentComponentState = HashMap()
                freshScreen = true
                applyIncrement(increment)
                loadedOnce = true
                // If the response carried no component for the content slot (e.g. a backend error
                // with only a message), drop the spinner instead of leaving it stuck on "Loading…".
                clearStaleLoading(target, loading)
            },
            onErr = {
                clearStaleLoading(target, loading)
                val reason = it.message ?: it.javaClass.simpleName
                onIslandFailure?.invoke(reason)
                showError("Navigation failed: $reason")
            },
        )
    }

    /**
     * Enters [route] with the answer to its load already in hand — a MicroFrontend its HOST resolved
     * (`resolve = SERVER`): painted without asking; everything after it (actions, triggers) goes to
     * this context's backend, the remote, as after [navigate].
     */
    fun enter(route: String?, consumedRoute: String?, serverSideType: String?, increment: JsonNode) {
        if (contentPane == null) return
        currentRoute = route ?: ""
        currentConsumedRoute = consumedRoute ?: ""
        currentServerSideType = serverSideType ?: ""
        navigationServerSideType = serverSideType ?: ""
        currentComponentState = HashMap()
        freshScreen = true
        applyIncrement(increment)
    }

    /** Removes [loading] from [target] if it is still the only thing there (nothing replaced it). */
    private fun clearStaleLoading(target: JComponent, loading: JComponent) {
        if (target.componentCount == 1 && target.getComponent(0) === loading) {
            target.removeAll()
            target.revalidate()
            target.repaint()
        }
    }

    /**
     * Runs an action. [onDone] (on the EDT) says how it ended ([ActionOutcome]) — a kanban move puts
     * its card back unless it went through. [within]: the run of the flow that started it, so that
     * whatever its answer starts is counted in that run ([FlowSteps]).
     */
    fun runAction(
        actionId: String,
        parameters: Map<String, Any?>?,
        silent: Boolean = false,
        origin: io.mateu.ijp.api.ActionOrigin? = null,
        within: FlowSteps.Run? = null,
        onDone: ((ActionOutcome) -> Unit)? = null,
    ) {
        // said at most once, whichever way the run ends — a pressed button waits on it to stop being busy
        val onDone = onDone?.let { once(it) }
        // where it came from (RunActionRqDto.origin): the caller's say, else silent = a trigger
        val told = io.mateu.ijp.api.ActionOrigin.defaultFor(origin, silent)
        if (contentPane == null || disposed) { onDone?.invoke(ActionOutcome.CANCELLED); return }

        // claimed on the client (a bound overlay's Apply / Cancel): never sent to the server
        if (localAction?.invoke(actionId) == true) { onDone?.invoke(ActionOutcome.OK); return }

        // A blocking task covers this view: nothing the user presses (a toolbar button outside the
        // layer, a shortcut) starts another action on it. Triggers and polling are silent and go on.
        if (!silent && viewBlock.isBlocked) { onDone?.invoke(ActionOutcome.CANCELLED); return }

        // Dirty guard on discarding actions (Cancel on an edit form): confirm before throwing away
        // unsaved changes on a tracked form.
        if (trackDirty && dirty && LeaveActions.isLeaveAction(actionId, currentActionIds)) {
            val choice = JOptionPane.showOptionDialog(
                contentPane,
                "There are unsaved changes. Discard them?",
                "Unsaved Changes",
                JOptionPane.YES_NO_OPTION,
                JOptionPane.WARNING_MESSAGE,
                null,
                arrayOf("Discard changes", "Keep editing"),
                "Keep editing",
            )
            if (choice != JOptionPane.YES_OPTION) { onDone?.invoke(ActionOutcome.CANCELLED); return }
            setDirtyState(false)
        }

        // Bulk actions (ActionDto.rowsSelectedRequired): guarded client-side — with no rows
        // selected show a notice (balloon) instead of dispatching, exactly like the web.
        if (screen.requiresRowSelection(actionId)) {
            val selected = currentComponentState["crud_selected_items"]
            val empty = when (selected) {
                is Collection<*> -> selected.isEmpty()
                is JsonNode -> !selected.isArray || selected.isEmpty
                else -> true
            }
            if (empty) {
                showMessage("You first need to select some rows", "warning")
                onDone?.invoke(ActionOutcome.ERROR)
                return
            }
        }

        // what is sent now is judged again (a trigger's own request judges nothing)
        if (told.kind != "trigger") forgetRefusals()

        // Client-side validation: actions flagged validationRequired (and the crud mediator's
        // submits, see ScreenDeclarations.requiresValidation) only fire if every validation
        // condition holds; otherwise surface inline field errors and re-render in place.
        if (screen.requiresValidation(actionId)) {
            // a field a client-side rule makes required (SetDataValue <field>.required) too
            val fieldErrors = ClientRules.requiredErrors(fieldAttributes, currentComponentState) +
                screen.fieldErrors(currentComponentState, appState)
            currentFieldErrors.clear()
            if (fieldErrors.isNotEmpty()) {
                currentFieldErrors.putAll(fieldErrors)
                rerenderCurrentForm()
                val summary = fieldErrors.entries.joinToString("; ") { "${it.key}: ${it.value}" }
                showMessage(summary, "warning", "There are validation errors")
                // A balloon is a visual affordance; a screen-reader user gets no signal that the
                // save was refused. Speak it, and put the focus on the first rejected field so
                // they are taken to the problem rather than told there is one somewhere.
                contentPane?.let { io.mateu.ijp.ui.announce(it, "There are validation errors. $summary") }
                focusFirstInvalidField(fieldErrors.keys.firstOrNull())
                onDone?.invoke(ActionOutcome.ERROR)
                return
            }
        }

        // @Action(confirmationRequired): ask first, with the declared texts — same order as the
        // web's mateu-component (selection guard, validation, then the question).
        screen.confirmation(actionId)?.let { action ->
            val asked = ActionConfirmation.askedOf(
                action, actionId, screenTree, mapper.valueToTree(currentComponentState), mapper.valueToTree(parameters ?: emptyMap<String, Any?>()),
            )
            val t = ActionConfirmation.textsOf(action, asked, io.mateu.ijp.ui.MoneyValues.uiLocale())
            // with no display to ask on (a headless render), the question is never answered yes
            if (java.awt.GraphicsEnvironment.isHeadless()) { onDone?.invoke(ActionOutcome.CANCELLED); return }
            val choice = JOptionPane.showOptionDialog(
                contentPane,
                t.message,
                t.header,
                JOptionPane.YES_NO_OPTION,
                if (t.destructive) JOptionPane.WARNING_MESSAGE else JOptionPane.QUESTION_MESSAGE,
                null,
                arrayOf(t.confirmationText, t.denialText),
                t.denialText,
            )
            if (choice != JOptionPane.YES_OPTION) { onDone?.invoke(ActionOutcome.CANCELLED); return }
        }

        // @RestAction/@RestData: call the external REST endpoint CLIENT-SIDE instead of dispatching
        // to the Mateu server — fetch + merge the response into the state + notify (fires on click
        // for a @RestAction button, and on mount for @RestData via its OnLoad __restdata__ action).
        screen.restAction(actionId)?.let { rest ->
            handleRestAction(rest, actionId, parameters, onDone)
            return
        }

        // A declared FLOW (the view's own actions lowered to commands) or — for an id the view does
        // NOT declare — the app's ACTION catalogue, owner first. Runs here with no round-trip; a
        // RunAction inside the flow comes back through runAction and resolves the same way.
        val resolved = ShellFlows.resolve(actionId, screen.actionDefs, session.actionCatalogue)
        FlowSteps.waitingFlowOf(resolved?.path("commands"))?.let { flow ->
            runWaitingFlow(flow, actionId, parameters, silent, within, onDone)
            return
        }
        if (ShellFlows.isClientRunnable(resolved) && flowDepth < 8) {
            val commands = resolved!!.path("commands")
            if (commands.isArray && !commands.isEmpty) {
                flowDepth++
                try {
                    FlowSteps.joining(within) { for (cmd in commands) handleCommand(cmd) }
                } finally {
                    flowDepth--
                }
                onDone?.invoke(ActionOutcome.OK)
                return
            }
            handleRestAction(resolved.path("restAction"), actionId, parameters, onDone)
            return
        }

        val serverSideType = ActionTargets.of(
            screen.bubbles(actionId), currentServerSideType, currentRoute,
            orchestratorServerSideType, orchestratorComponentRoute, navigationServerSideType,
        )
        val generation = polling.generation
        if (screen.isStreamed(actionId)) {
            // a LongTask: each increment is applied as it arrives — its Progress commands feed the
            // session's task center (platform tasks), which outlives this view
            val taskIds = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
            val streamRoute = currentRoute
            val retry: () -> Unit = { runAction(actionId, parameters, silent, origin, within) }
            // any error, a failed task, or an answer held for a step-up (a stream cannot ask, so the
            // action did not run): a failure, whatever came after it
            val failed = java.util.concurrent.atomic.AtomicBoolean()
            // the user cancelled its task: neither a success nor a failure
            val cancelled = java.util.concurrent.atomic.AtomicBoolean()
            background(
                work = {
                    apiClient.runActionStream(
                        currentRoute, currentConsumedRoute, actionId, serverSideType,
                        currentComponentId, currentComponentState, appState, parameters ?: emptyMap(), embeddedChrome, told,
                    ) { increment ->
                        val reported = ProgressTasks.commandsOf(increment)
                        if (ActionOutcome.of(increment) != ActionOutcome.OK || reported.any { it.state == TaskState.FAILED }) failed.set(true)
                        if (reported.any { it.state == TaskState.CANCELLED }) cancelled.set(true)
                        reported.forEach { taskIds.add(it.taskId) }
                        // remembered for the IDE session: a reload or a broken stream picks it up again
                        session.observeTasks(reported, streamRoute, serverSideType)
                        SwingUtilities.invokeLater {
                            streamRetry = retry
                            try { FlowSteps.joining(within) { applyIncrement(increment) } } finally { streamRetry = null }
                        }
                    }
                    com.fasterxml.jackson.databind.node.NullNode.instance
                },
                onOk = {
                    try {
                        // a task the stream left running is resumed (the server keeps it for a grace period)
                        session.streamEnded(taskIds)
                        releaseView(taskIds)
                        // told once, off ALL its answers: an error or a failed task in any of them is a
                        // failure whatever came after it; a task the user cancelled is neither
                        if (failed.get()) onDone?.invoke(ActionOutcome.ERROR)
                        else if (cancelled.get()) onDone?.invoke(ActionOutcome.CANCELLED)
                        else {
                            polling.actionSucceeded(generation, actionId)
                            onDone?.invoke(ActionOutcome.OK)
                        }
                    } finally {
                        onDone?.invoke(ActionOutcome.ERROR)
                    }
                },
                onErr = {
                    session.streamEnded(taskIds)
                    releaseView(taskIds)
                    if (silent) println("[Mateu] action '$actionId' failed: ${it.message}")
                    else showError("Action failed: ${it.message}")
                    onDone?.invoke(ActionOutcome.ERROR)
                },
            )
            return
        }
        // read the context NOW, on the EDT: the work runs later on a pool thread, by when another
        // island's OnLoad may have re-aimed it (its search then went out as the other island)
        val rqRoute = currentRoute
        val rqConsumedRoute = currentConsumedRoute
        val rqComponentId = currentComponentId
        // One Save across levels: a validationRequired action posts the loaded islands' states too
        val rqState: Map<String, Any?> = if (screen.requiresValidation(actionId))
            HostSaveIslands.withIslands(HashMap(currentComponentState), loadedHostSaveIslands())
        else HashMap(currentComponentState)
        // @Action(offline = QUEUE) on a UI that works offline: the first attempt already carries the
        // key a queued retry sends, and a failure to reach the server keeps it in the offline log
        val queue = (apiClient.offline as? io.mateu.ijp.offline.OwnerBoundOffline)?.takeIf { screen.isQueued(actionId) && it.canQueue() }
        // kept in the copy of whoever ran it, or nowhere: somebody else may be signed in by then
        val copy = queue?.current
        val idempotencyKey = queue?.let { java.util.UUID.randomUUID().toString() }
        val rqAppState = HashMap(appState)
        background(
            work = {
                apiClient.runAction(
                    rqRoute, rqConsumedRoute, actionId, serverSideType,
                    rqComponentId, rqState, rqAppState, parameters ?: emptyMap(), embeddedChrome, told,
                    idempotencyKey = idempotencyKey,
                    // repeated after a 401 only as whoever pressed it; with no token the server decides
                    mayGoWith = copy?.let { mine -> { token -> token.isNullOrBlank() || mine.asOwner(token) } },
                )
            },
            onOk = { increment ->
                // an answer that fails to render still ends the run (a busy button is put back)
                try {
                    currentComponentState = HashMap()
                    FlowSteps.joining(within) { applyIncrement(increment) }
                    // A handler that threw is answered with an error message (the server's error
                    // boundary), not an HTTP error: the action FAILED, as on the web — a Kanban move
                    // puts its card back, and no OnSuccess runs (final review M10).
                    // One the user did not confirm (a step-up) did not run: nothing that waits for it goes on.
                    val outcome = ActionOutcome.of(increment)
                    // OnSuccess triggers (the polling loop) — only if still on the screen that dispatched it
                    if (outcome == ActionOutcome.OK) polling.actionSucceeded(generation, actionId)
                    onDone?.invoke(outcome)
                } finally {
                    onDone?.invoke(ActionOutcome.ERROR)
                }
            },
            onErr = {
                val kind = io.mateu.ijp.offline.Failures.classify(it).kind
                if (queue != null && idempotencyKey != null && (kind == "offline" || kind == "timeout")) {
                    val request = linkedMapOf<String, Any?>(
                        "route" to rqRoute, "consumedRoute" to rqConsumedRoute, "actionId" to actionId,
                        "serverSideType" to serverSideType, "initiatorComponentId" to rqComponentId,
                        "componentState" to rqState, "appState" to rqAppState, "parameters" to (parameters ?: emptyMap<String, Any?>()),
                    )
                    val label = listOfNotNull(lastWindowTitle?.takeIf { t -> t.isNotBlank() }, screen.labelOf(actionId)).joinToString(" · ").ifBlank { actionId }
                    val kept = runCatching { queue.refresh() === copy && copy?.enqueueAction(request, idempotencyKey, label) == true }.getOrDefault(false)
                    val texts = queue.current?.session?.texts ?: io.mateu.ijp.offline.OfflineTexts(io.mateu.ijp.ui.MoneyValues.uiLocale())
                    if (kept) showMessage(texts["actionQueued"], "warning") else showError(texts["actionNotKept"])
                    contentPane?.let { pane -> if (kept) io.mateu.ijp.ui.announce(pane, texts["actionQueued"]) }
                    // kept for later: neither done nor failed yet
                    onDone?.invoke(if (kept) ActionOutcome.CANCELLED else ActionOutcome.ERROR)
                    return@background
                }
                if (silent) println("[Mateu] action '$actionId' failed: ${it.message}")
                else showError("Action failed: ${it.message}")
                onDone?.invoke(ActionOutcome.ERROR)
            },
        )
    }

    // ── flows that wait (FlowSteps) ────────────────────────────────────────────────────
    private var flowSeat = FlowSeat(this)

    /** The view this one opened from, when it is an overlay's body: where a Navigate goes once it is closed. */
    private var opener: AppContext? = null

    /** This context draws the overlay [previous] drew: that one's flows go on here. */
    internal fun takeOver(previous: AppContext) {
        flowSeat = previous.flowSeat
        flowSeat.context = this
    }

    /** The overlay this context fills was closed: by the user, or by a command. */
    internal fun overlayClosed(byUser: Boolean) {
        flowSeat.closed = true
        if (!byUser) return
        flowSeat.cancelWaiting()
        islands.toList().forEach { it.context.overlayClosed(true) }
    }

    /** This view and the ones that hold it, innermost first. */
    private val holders: Sequence<AppContext> get() = generateSequence(flowSeat.context) { it.host?.flowSeat?.context }

    private val onScreen: Boolean get() = contentPane != null && holders.none { it.disposed || it.flowSeat.closed }

    /**
     * Runs a declared flow that waits for its actions. It is one run however long it takes: [onDone]
     * comes at its end, so the button that started it stays busy, and a second press starts no other.
     */
    private fun runWaitingFlow(
        flow: JsonNode,
        actionId: String,
        parameters: Map<String, Any?>?,
        silent: Boolean,
        within: FlowSteps.Run?,
        onDone: ((ActionOutcome) -> Unit)?,
    ) {
        val seat = flowSeat
        // part of another run, the run's own chain and budget bound it
        val slot = actionId.takeIf { it.isNotEmpty() && within == null && FlowSteps.active == null }
        if (slot != null && !seat.running.add(slot)) { onDone?.invoke(ActionOutcome.CANCELLED); return }
        FlowSteps.start(flow, ViewFlowHost(seat, parameters.orEmpty(), silent), actionId, within) { outcome ->
            slot?.let { seat.running.remove(it) }
            onDone?.invoke(outcome)
        }
    }

    private class ViewFlowHost(
        private val seat: FlowSeat,
        private val parameters: Map<String, Any?>,
        private val silent: Boolean,
    ) : FlowSteps.Host {
        private val screen = seat.screen
        private val view: AppContext get() = seat.context
        override val owner = seat.owner

        /** What a step reads, as it is now, with the action's parameters on top of the state. */
        private fun scope(): Map<String, Any?> = mapOf(
            "state" to HashMap(view.currentComponentState).apply { putAll(parameters) },
            "data" to view.currentData, "appState" to view.appState, "appData" to view.session.appData,
            "route" to view.routeScope,
        )

        override fun apply(command: JsonNode): Boolean {
            when (command.text("type")) {
                "NavigateTo" -> view.openRoute(Expressions.interpolateUrl(command.path("data").asText(""), scope()))
                "CloseModal" -> {
                    val own = view.isInTopOverlay()
                    view.session.closeTopOverlay()
                    view.dispatchNamedEvent(command.path("data"))
                    return own
                }
                else -> view.handleCommand(command)
            }
            return false
        }

        override fun run(actionId: String, parameters: JsonNode?, run: FlowSteps.Run, last: Boolean, done: (FlowSteps.Answer) -> Unit) {
            if (actionId == "search") view.seedSearchState()
            var ended = false
            var settled: () -> Unit = {}
            val settle = { answer: FlowSteps.Answer -> if (!ended) { ended = true; settled(); done(answer) } }
            settled = seat.awaiting { settle(FlowSteps.Answer(ActionOutcome.CANCELLED)) }
            seat.closedByAnswer = false
            val open = view.onScreen
            var called = true
            view.runAction(actionId, parameters?.let { view.jsonToParams(it) }, silent, within = run) { outcome ->
                // closed by its own answer, or at once by a client-side action (a bound overlay's Apply)
                val closed = seat.closedByAnswer || (called && open && !view.onScreen)
                settle(FlowSteps.Answer(outcome, closed && outcome == ActionOutcome.OK))
            }
            called = false
        }

        override fun flowOf(actionId: String): JsonNode? =
            if (view.screen.restAction(actionId) != null) null
            else FlowSteps.flowOfCommands(ShellFlows.resolve(actionId, view.screen.actionDefs, view.session.actionCatalogue)?.path("commands"))

        override fun condition(expr: String) = Expressions.condition(expr, scope())
        override fun alive() = seat.screen == screen && view.onScreen
        override fun warn(message: String) = println("[Mateu] $message")
        override fun fail(failure: FlowSteps.Failure, message: String) {
            println("[Mateu] ${failure.code}: $message")
            view.showError(FlowSteps.texts(io.mateu.ijp.ui.MoneyValues.uiLocale()).stopped)
        }
    }

    /** Whether the overlay in front holds this view. */
    private fun isInTopOverlay(): Boolean = session.topOverlay()?.let { top -> holders.any { it === top } } == true

    /**
     * Runs a @RestAction/@RestData descriptor: fetch the external endpoint CLIENT-SIDE (url/headers/
     * body interpolated from the live state), then merge the object at resultPath into the form
     * state (so bound fields refresh) and show a success notification; an error shows a failure one.
     * No server round-trip — the plugin analogue of the web's mateu-component.handleRestAction.
     */
    private fun handleRestAction(
        rest: JsonNode,
        actionId: String? = null,
        parameters: Map<String, Any?>? = null,
        onDone: ((ActionOutcome) -> Unit)? = null,
    ) {
        val onDone = onDone?.let { once(it) }
        val source = rest.path("source")
        // the call's own parameters (a kanban move's _cardId/_toColumnId and the moved card's item)
        // sit over the state its templates read — the proxied leg merges them the same way server-side
        val callState = HashMap<String, Any?>(currentComponentState).apply { putAll(parameters.orEmpty()) }
        val ctx = mapOf<String, Any?>("state" to callState, "appState" to appState, "route" to routeScope)
        background(
            work = {
                // SAMPLE mode: a sampled source is neither fetched nor proxied — a read answers with a
                // copy of the sample, a write succeeds with null (nothing persisted, nothing to merge).
                val sampled = session.sources.sampledResponse(source)
                val resolvedSource = session.sources.resolveRestSource(source)
                val offlineCall = io.mateu.ijp.ui.RestFetch.restCall(source, resolvedSource,
                    resolvedSource.text("method").ifBlank { "GET" }.uppercase(), ctx, session.sources)
                if (sampled != null) {
                    sampled
                } else apiClient.interceptRest(offlineCall) { if (session.sources.viaProxy(source)) {
                    // Proxy mode: route through the Mateu server (no CORS, secrets injected
                    // server-side) via the reserved __restfetch__ action. The __restdata__
                    // (screen-load) id resolves the class @RestData source; any other id is a
                    // @RestAction method — hence the source kind.
                    val kind = if (actionId == "__restdata__") "data" else "action"
                    fetchViaProxy(kind, actionId.orEmpty(), parameters.orEmpty())
                } else {
                    // A by-ref surface carries only the name: url, method, headers and body (like
                    // `proxy`) come from the RESOLVED source, or the call would go to an empty url.
                    val target = session.sources.resolveRestSource(source)
                    val url = Expressions.interpolateUrl(target.text("url"), ctx)
                    val method = target.text("method").ifBlank { "GET" }.uppercase()
                    val headers = LinkedHashMap<String, String>()
                    target.path("headers").properties().forEach { (k, v) ->
                        headers[k] = Expressions.interpolate(v.asText(""), ctx)
                    }
                    val body = target.get("body")?.asText("").orEmpty().let {
                        if (it.isBlank()) null else Expressions.interpolateBody(it, headers, ctx)
                    }
                    // A registered client-side auth provider supplies dynamic headers (merged last).
                    headers.putAll(io.mateu.ijp.ui.RestFetch.authHeaders(url, method))
                    apiClient.fetchExternal(url, method, headers, body)
                } }
            },
            onOk = { json -> try {
                // resultPath: a string (possibly empty = whole response) merges into the state;
                // null/absent (a @RestAction fire-and-toast) merges nothing.
                val resultPath = rest.get("resultPath")
                if (resultPath != null && resultPath.isTextual) {
                    val merged = ScreenShapes.valueAtPath(json, resultPath.asText())
                    if (merged != null && merged.isObject) {
                        merged.properties().forEach { (k, v) -> currentComponentState[k] = v }
                        rerenderCurrentForm()
                        // a record page's `data:` source fills the state AFTER the server's answer:
                        // its title ("${'$'}{state.title}") resolves only now
                        followPageTitle()
                    }
                }
                // after the result merged into the state, the call's parameters still over it
                val after = mapOf<String, Any?>(
                    "state" to HashMap<String, Any?>(currentComponentState).apply { putAll(parameters.orEmpty()) },
                    "appState" to appState,
                )
                val message = Expressions.interpolate(rest.get("successMessage")?.asText("").orEmpty(), after)
                if (message.isNotBlank()) showMessage(message, "success")
                onDone?.invoke(ActionOutcome.OK)
            } finally {
                // a result that fails to merge still ends the run (a busy button is put back)
                onDone?.invoke(ActionOutcome.ERROR)
            } },
            onErr = {
                val refused = it as? io.mateu.ijp.api.ServiceRestException
                when {
                    silentErrors -> println("[Mateu] rest action failed: ${it.message}")
                    it is io.mateu.ijp.api.StepUp.NotConfirmed && it.cancelled -> {} // the user said no
                    // a validation answer naming the form's fields marks them, like a client-side one
                    actionId != "__restdata__" && refused != null && showServiceFieldErrors(refused.fieldErrors) -> {}
                    refused != null -> showMessage(refused.message ?: "Request failed", "error")
                    else -> showMessage("Request failed", "error")
                }
                // a "no" to the step-up of its source: nothing ran, which is no failure
                onDone?.invoke(if ((it as? io.mateu.ijp.api.StepUp.NotConfirmed)?.cancelled == true) ActionOutcome.CANCELLED else ActionOutcome.ERROR)
            },
        )
    }

    /**
     * A service refused a write naming fields (its problem+json), or a server message does
     * (`Message.invalid`): each lands on the form field it names
     * ([io.mateu.ijp.api.ServiceErrors.fieldTarget]), the form is re-drawn with the messages, the user
     * is told (by the fields' labels) and the focus goes to the first. Each lasts until its field is
     * edited, all of them until the form is sent again. False when there is nothing to show.
     */
    private fun showServiceFieldErrors(fieldErrors: Map<String, String>, title: String = "", text: String = ""): Boolean {
        if (fieldErrors.isEmpty()) return false
        val labels = fieldLabels()
        val ids = labels.keys + currentComponentState.keys + fieldAttributes.keys
        val placed = LinkedHashMap<String, String>()
        val lines = ArrayList<String>()
        for ((name, message) in fieldErrors) {
            val id = io.mateu.ijp.api.ServiceErrors.fieldTarget(name, ids)
            if (id != null) placed[id] = message
            lines += "${id?.let { labels[it] ?: it } ?: name}: $message"
        }
        val summary = (listOfNotNull(text.ifBlank { null }) + lines).joinToString("; ")
        val header = title.ifBlank { "There are validation errors" }
        if (placed.isNotEmpty()) {
            currentFieldErrors.clear()
            currentFieldErrors.putAll(placed)
            refusedFields.clear()
            refusedFields.addAll(placed.keys)
            rerenderCurrentForm()
        }
        showMessage(summary, "warning", header)
        contentPane?.let { io.mateu.ijp.ui.announce(it, "$header. $summary") }
        placed.keys.firstOrNull()?.let { focusFirstInvalidField(it) }
        return true
    }

    /** A message's `fieldErrors`, said by this view's form; with none it is a notice like any other. */
    private fun saidByTheForm(spec: MessageSpec): Boolean {
        if (spec.fieldErrors.isEmpty() || fieldLabels().isEmpty()) return false
        // the server's own text is only worth saying when it is not the list of the fields' messages
        return showServiceFieldErrors(spec.fieldErrors, spec.title, spec.text.takeIf { it != spec.fieldErrors.values.joinToString("\n") }.orEmpty())
    }

    /** The fields the server refused. */
    private val refusedFields = HashSet<String>()

    private fun forgetRefusals() {
        if (refusedFields.isEmpty()) return
        refusedFields.forEach { currentFieldErrors.remove(it) }
        refusedFields.clear()
        rerenderCurrentForm()
    }

    /** The labels of the form's fields, by id: the whole tree, metadata included. */
    private fun fieldLabels(): Map<String, String> {
        val labels = LinkedHashMap<String, String>()
        fun visit(node: JsonNode) {
            val id = node.text("fieldId")
            if (node.text("type") == "FormField" && id.isNotBlank()) labels.putIfAbsent(id, node.text("label").ifBlank { id })
            node.forEach { visit(it) }
        }
        screenTree?.let { visit(it) }
        return labels
    }

    /**
     * A YAML record page is named by the server before its record arrives (the route's "28", or the
     * listing's "Exhibitions"): once the page's own title template resolves ("Voyager 1"), the
     * view's title — its editor tab — follows it ([WindowTitle]).
     */
    private fun followPageTitle() {
        WindowTitle.resolved(lastContent, currentComponentState, routeScope)?.let { if (it != lastWindowTitle) setWindowTitle(it) }
    }

    /**
     * Proxy-mode external fetch: route a DECLARED REST source through the Mateu server via the
     * reserved __restfetch__ action (the server resolves the source, injects `${'$'}{secret.X}` and
     * fetches server-side — no CORS, secrets off the client). Returns the raw JSON the server
     * fetched (appData._restfetch). Runs on the CALLER's thread (options/rows/action already fetch
     * on a background worker), so no extra threading here.
     */
    fun fetchViaProxy(sourceKind: String, sourceId: String, extra: Map<String, Any?> = emptyMap()): JsonNode {
        val increment = apiClient.runAction(
            currentRoute, currentConsumedRoute, "__restfetch__", currentServerSideType,
            currentComponentId, currentComponentState, appState,
            extra + mapOf("_sourceKind" to sourceKind, "_sourceId" to sourceId), embeddedChrome,
        )
        // its source asked for a step-up nobody confirmed: the write was not made
        if (sourceKind == "action" && io.mateu.ijp.api.StepUp.didNotRun(increment)) {
            throw io.mateu.ijp.api.StepUp.NotConfirmed(io.mateu.ijp.api.StepUp.wasCancelled(increment))
        }
        // The endpoint's failure the server reports in appData._restfetchError THROWS, like the web's
        // and RN's: read as success it showed "Deleted" for a delete that failed and left a refused
        // Kanban move where it was dropped (final review M11). Every caller already catches.
        val failure = increment.path("appData").path("_restfetchError")
        if (!failure.isMissingNode && !failure.isNull) {
            val status = failure.path("status").asInt(0)
            val detail = failure.path("detail").takeIf { it.isTextual && it.asText().isNotBlank() }?.asText()
            val fields = LinkedHashMap<String, String>()
            failure.path("fieldErrors").properties().forEach { (k, v) -> if (v.isTextual && v.asText().isNotBlank()) fields[k] = v.asText() }
            throw io.mateu.ijp.api.ServiceRestException(status, detail, fields)
        }
        return increment.path("appData").path("_restfetch")
    }

    // ── action bubbling / validation (framework-neutral, ported verbatim) ─────────────
    fun captureComponentContext(sscNode: JsonNode, serverSideType: String) {
        screenTree = sscNode
        screen = ScreenDeclarations.of(sscNode)
        val actionNodes = sscNode.path("actions")
        // the view's own action ids: a wizard's (it advertises `next`) `back` is a step, not a leave
        currentActionIds = actionNodes.mapNotNull { node -> node.path("id").asText("").takeIf { it.isNotEmpty() } }
        // A catalogue REST call reached from the menu runs against the latest loaded view.
        session.restActionRunner = { id, rest, done -> SwingUtilities.invokeLater { handleRestAction(rest, id, onDone = done) } }
        fieldAttributes.clear()
        actionBanners.clear() // action banners don't survive a component (re)load
        emitsName = sscNode.text("emitsName", sscNode.text("serverSideType"))
        registerShortcutActions(actionNodes)
        // A freshly-(re)loaded component starts clean; the wire flag says whether to track edits
        // (mirrors the web dirtyGuard reset tied to the lifecycle that rebuilds formerState).
        trackDirty = sscNode.bool("confirmOnNavigationIfDirty")
        setDirtyState(false)

        val initialData = sscNode.path("initialData")
        val componentRoute = initialData.text("componentRoute", initialData.text("_componentRoute"))
        if (componentRoute.isNotBlank() && serverSideType.isNotBlank()) {
            orchestratorServerSideType = serverSideType
            orchestratorComponentRoute = componentRoute
        }
    }

    // Actions with a Mateu shortcut (`@Action(shortcut="ctrl+alt+d")`), registered as REAL IDE
    // shortcuts scoped to this view's root component — they show in tooltips, respect focus, and
    // never fight the editor's keymap outside the view. Re-registered on every component (re)load.
    private val shortcutActions = ArrayList<com.intellij.openapi.actionSystem.AnAction>()

    /**
     * Puts the focus on the control the server (or client validation) rejected.
     *
     * Fields are found by the `fieldId` the renderer stamps as a client property, so this needs no
     * second map from id to component and cannot drift as the field branches change.
     */
    private fun focusFirstInvalidField(fieldId: String?) {
        if (fieldId == null) return
        val root = contentPane ?: return
        // A field in a tab that is not selected (at any depth), in a collapsed panel or in a folded
        // foldout panel: unfold it, select every tab on the way and open the panels, outermost
        // first, then focus it.
        io.mateu.ijp.ui.RevealInvalid.locate(root) { it.getClientProperty("mateu.fieldId") == fieldId }?.let {
            io.mateu.ijp.ui.RevealInvalid.reveal(it)
            javax.swing.SwingUtilities.invokeLater { it.requestFocusInWindow() }
        }
    }

    private fun registerShortcutActions(actionNodes: JsonNode) {
        val root = contentPane ?: return
        for (a in shortcutActions) a.unregisterCustomShortcutSet(root)
        shortcutActions.clear()
        // App-wide shortcuts (@AppShortcut) on this view too, minus the keys the screen itself uses:
        // the screen's own shortcut wins (see AppShortcuts.bindable).
        val screenKeys = if (actionNodes.isArray) actionNodes.map { it.text("shortcut") }.filter { it.isNotBlank() } else emptyList()
        registerAppShortcuts(root, screenKeys)
        if (!actionNodes.isArray) return
        for (a in actionNodes) {
            val id = a.text("id")
            val keyStroke = ShortcutKeys.keyStroke(a.text("shortcut")) ?: continue
            if (id.isBlank()) continue
            val action = object : com.intellij.openapi.actionSystem.AnAction() {
                override fun actionPerformed(e: com.intellij.openapi.actionSystem.AnActionEvent) {
                    runAction(id, null, origin = io.mateu.ijp.api.ActionOrigin.SHORTCUT)
                }
            }
            action.registerCustomShortcutSet(
                com.intellij.openapi.actionSystem.CustomShortcutSet(keyStroke), root,
            )
            shortcutActions.add(action)
        }
    }

    /** The navigator (no server-side screen of its own): (re)binds just the app shortcuts on its root. */
    fun bindAppShortcuts() = registerShortcutActions(com.fasterxml.jackson.databind.node.MissingNode.getInstance())

    /**
     * Binds the app's shortcuts (and "?" → the shortcuts list) on [root], skipping those the screen
     * binds itself. Registered as IDE actions scoped to the component, like the screen's; removed
     * with them on the next (re)load.
     */
    fun registerAppShortcuts(root: JComponent, screenKeys: Collection<String> = emptyList()) {
        val shortcuts = session.appShortcuts
        if (shortcuts.isEmpty()) return
        for (s in AppShortcuts.bindable(shortcuts, screenKeys)) {
            val keyStroke = AppShortcuts.keyStrokeSpec(s.key)?.let { javax.swing.KeyStroke.getKeyStroke(it) } ?: continue
            val action = object : com.intellij.openapi.actionSystem.AnAction() {
                override fun actionPerformed(e: com.intellij.openapi.actionSystem.AnActionEvent) {
                    io.mateu.ijp.ui.runAppShortcut(session, s)
                }
            }
            action.registerCustomShortcutSet(com.intellij.openapi.actionSystem.CustomShortcutSet(keyStroke), root)
            shortcutActions.add(action)
        }
        val help = object : com.intellij.openapi.actionSystem.AnAction() {
            override fun actionPerformed(e: com.intellij.openapi.actionSystem.AnActionEvent) {
                io.mateu.ijp.ui.showShortcutsDialog(session, root)
            }
            // "?" is a character: never steal it from a text field
            override fun update(e: com.intellij.openapi.actionSystem.AnActionEvent) {
                val focus = java.awt.KeyboardFocusManager.getCurrentKeyboardFocusManager().focusOwner
                e.presentation.isEnabled = focus !is javax.swing.text.JTextComponent
            }
            override fun getActionUpdateThread() = com.intellij.openapi.actionSystem.ActionUpdateThread.EDT
        }
        javax.swing.KeyStroke.getKeyStroke("shift SLASH")?.let {
            help.registerCustomShortcutSet(com.intellij.openapi.actionSystem.CustomShortcutSet(it), root)
            shortcutActions.add(help)
        }
    }

    /** Public re-render hook for widgets that swap their own subtree (signature accept, etc.). */
    fun rerenderForm() = rerenderCurrentForm()

    private fun rerenderCurrentForm() {
        val container = currentFormContainer ?: return
        val children = currentFormChildren ?: return
        val liveState: JsonNode = mapper.valueToTree(currentComponentState)
        SwingUtilities.invokeLater {
            putChildren(container, ComponentRenderer(this), children, liveState, liveState)
        }
    }

    // ── increment application ─────────────────────────────────────────────────────────
    fun applyIncrement(increment: JsonNode?) {
        // an answer still in flight when the view went must not bring its polling back
        if (increment == null || disposed) return
        // first: the components about to render may fetch from the sources they name
        session.sources.addReferencedRestSources(increment.path("restSources"))

        val fragments = increment.path("fragments")
        if (fragments.isArray) for (fragment in fragments) applyFragment(fragment)
        // a state-only answer re-renders nothing: the §B controls still follow it
        if (fragments.isArray && !fragments.isEmpty) SwingUtilities.invokeLater { refreshLiveActions() }

        // Messages are semantics (MessageDto: severity, persistence, actions, key): the host shows
        // them as IDE notifications. Their actions — Undo among them (style `undo`) — run on THIS
        // context, the initiator component whose action produced the message.
        for (spec in MessageSpecs.messagesOf(increment)) {
            // a message that names fields belongs to the form that asked: each says it in its place
            if (saidByTheForm(spec)) continue
            if (spec.text.isBlank()) continue
            session.rememberMessage(io.mateu.ijp.mcp.ScreenSummary.Message(spec.variant, spec.title, spec.text))
            // an inbox message while the IDE is not in front: the OS too (@App(osNotifications))
            session.osNotice(OsNotices.Event.InboxMessage(spec))
            val presenter = session.messagePresenter
            if (presenter != null && !silentErrors) {
                SwingUtilities.invokeLater { presenter(spec) { action -> runNoticeAction(action) } }
            } else {
                val first = spec.actions.firstOrNull()
                val undo: Pair<String, () -> Unit>? = first?.let {
                    it.labelFor(io.mateu.ijp.ui.MoneyValues.uiLocale()) to { runNoticeAction(it) }
                }
                SwingUtilities.invokeLater { showMessage(spec.text, spec.variant, spec.title, undo) }
            }
        }

        // Long-running tasks (Progress commands): the session's task center, shown by the platform;
        // a blocking one also covers this view while the stream that started it runs.
        for (task in ProgressTasks.commandsOf(increment)) {
            val retry = streamRetry
            session.tasks.report(
                task, increment,
                cancel = { cancelTask(task) },
                runAction = { runNoticeAction(it) },
                retry = retry,
            )
            if (viewBlock.observe(task, fromStream = retry != null)) onViewBlockChanged?.invoke()
        }
        // the inbox changed (NotificationsChanged in an action's answer)
        session.inbox.applyChanges(InboxItems.changesOf(increment))

        val commands = increment.path("commands")
        if (commands.isArray) for (cmd in commands) handleCommand(cmd)

        followPageTitle()

        // Action-returned banners (PageBanner/PageBanners): bare returns replace, .append accumulates.
        val banners = increment.path("banners")
        if (banners.isArray && banners.size() > 0) {
            if (!increment.bool("appendBanners")) actionBanners.clear()
            for (b in banners) actionBanners.add(b)
            rerenderCurrentForm()
        }

        val newAppState = increment.path("appState")
        if (!newAppState.isNull && newAppState.isObject) {
            newAppState.properties().forEach { (k, v) -> appState[k] = v }
        }
        // `_…` entries are answers to the plugin itself (_restfetch, _notifications)
        increment.path("appData").takeIf { it.isObject }?.properties()
            ?.forEach { (k, v) -> if (!k.startsWith("_")) session.appData[k] = v }
    }

    private fun applyFragment(fragment: JsonNode) {
        val targetId = fragment.text("targetComponentId")
        val action = fragment.text("action", "Replace")
        val component = fragment.path("component")
        val state = fragment.path("state")
        val data = fragment.path("data")
        // a fragment that draws a view (not an overlay) brings the route scope of the route it answers
        if (!component.isMissingNode && !component.isNull && !action.equals("Add", ignoreCase = true)) {
            val params = data.path(Expressions.ROUTE_PARAMS_KEY)
            @Suppress("UNCHECKED_CAST")
            routeScope = if (params.isObject) mapper.convertValue(params, Map::class.java) as Map<String, Any?> else emptyMap()
            trail = data.path(io.mateu.ijp.ui.TrailCrumbs.KEY).takeIf { it.isArray }
            currentData.clear()
        }
        if (!action.equals("Add", ignoreCase = true) && data.isObject) data.properties().forEach { (k, v) -> currentData[k] = v }

        // The app shell carries the REST source catalogue (AppDto.restSources); register it so a
        // surface that references a source by `ref` can resolve it (top-level App, or the App child
        // of a mediator ServerSide wrapper).
        val appMeta = component.path("metadata").takeIf { it.text("type") == "App" }
            ?: component.path("children").path(0).path("metadata").takeIf { it.text("type") == "App" }
        if (appMeta != null && appMeta.has("restSources")) session.sources.registerRestSources(appMeta.path("restSources"))
        if (appMeta != null && appMeta.has("actionCatalogue")) session.actionCatalogue = appMeta.path("actionCatalogue")
        // the app's locale (AppDto.locale) writes its amounts of money
        if (appMeta != null && appMeta.path("locale").isTextual) io.mateu.ijp.ui.MoneyValues.setAppLocale(appMeta.path("locale").asText())
        // Sample mode is only ever switched ON by the app (the server opted in with mateu.sources.mock).
        if (appMeta != null && appMeta.path("mockSources").asBoolean(false)) session.sources.setSampleMode(true)

        // Overlay fragments (action Add + Drawer/Dialog component) stack over the page instead of
        // replacing it — shown as a side panel anchored to the IDE window.
        val overlayType = component.path("metadata").text("type")
        if (action.equals("Add", ignoreCase = true) && (overlayType == "Drawer" || overlayType == "Dialog")) {
            SwingUtilities.invokeLater { openOverlay(component, state, data) }
            return
        }

        // A state update aimed at an open overlay (a LongTask's progress dialog) belongs to it.
        if ((component.isNull || component.isMissingNode) && state.isObject && targetId.isNotBlank()) {
            val update = session.overlayStateUpdaters[targetId]
            if (update != null) {
                SwingUtilities.invokeLater { update(state) }
                return
            }
        }

        val target = if (targetId.isBlank()) contentPane else (registry[targetId] ?: contentPane)

        if (component.isNull || component.isMissingNode) {
            // Data-only fragment — push to a registered data handler (e.g. Crud search results).
            if (!data.isNull && !data.isMissingNode) {
                // Field-scoped first: lookup responses are keyed by fieldId and must not hit the
                // crud fallback.
                if (data.isObject) {
                    var consumed = false
                    data.fieldNames().forEach { key ->
                        fieldDataHandlers[key]?.let { it(data.path(key)); consumed = true }
                    }
                    if (consumed) return
                }
                val key = targetId.ifBlank { "ux_main" }
                val handler = dataHandlers[key] ?: dataHandlers["crud"]
                if (handler != null) handler(data)
                return
            }
            // State-only navigation fragment from a CRUD orchestrator (view/new/save): follow up by
            // loading the resolved full route (desktop stand-in for the web's history navigation).
            if (state.isObject && state.has("_route") && state.has("_componentRoute")) {
                val stateComp = state.text("_componentRoute")
                // The mediator emits a route RELATIVE to its component route; when it doesn't repeat
                // that prefix (`_componentRoute` == ""), fall back to this context's consumed route
                // (e.g. "/products") — otherwise the route would be a bare "/0130" that resolves to
                // nothing (or back to the listing).
                val base = stateComp.ifBlank { currentConsumedRoute }
                val routeSuffix = state.text("_route")
                if (MediatorRoutes.stays(currentInnerRoute, routeSuffix)) {
                    // Same inner route as what's already rendered (e.g. a row action answering
                    // "/list" to a listing): stay put — a RunAction command (e.g. "search") in the
                    // same increment refreshes the data.
                    state.properties().forEach { (k, v) -> currentComponentState[k] = v }
                    return
                }
                val fullRoute = base + routeSuffix
                val sst = if (orchestratorServerSideType.isNotBlank() && orchestratorComponentRoute == stateComp) {
                    orchestratorServerSideType
                } else {
                    // The navigation target (the crud orchestrator on detail views) resolves crud
                    // sub-routes like /0001/edit; the inner view's own sst does not.
                    navigationServerSideType.ifBlank { currentServerSideType }
                }
                val opener = detailOpener
                val isDetail = routeSuffix.isNotBlank() && fullRoute != base
                if (opener != null && isDetail) {
                    // CRUD list → detail/new/edit: open in a central editor tab; the listing stays
                    // in the bottom tool window untouched (its inner route doesn't change).
                    val label = ScreenShapes.detailLabel(routeSuffix)
                    SwingUtilities.invokeLater { opener(label, fullRoute, base, sst) }
                } else {
                    currentInnerRoute = routeSuffix.trim('/')
                    SwingUtilities.invokeLater { navigate(fullRoute, base, sst, "") }
                }
                return
            }
            // State-only update with NO navigation route: an action mutated its model and the server
            // sent the fresh state (e.g. a @Toolbar method adding a grid row). The web merges it into
            // the component state and re-renders — do the same with the captured form children.
            if (state.isObject && state.fieldNames().hasNext()) {
                state.properties().forEach { (k, v) -> currentComponentState[k] = v }
                rerenderCurrentForm()
            }
            return
        }

        if (target == null) return
        // A content fragment carrying the mediator's `_route` tells us which inner route is being
        // rendered (e.g. "list" on the listing load) — the baseline for stay-in-place detection.
        if (target === contentPane) lastContent = component
        if (target === contentPane && state.isObject && state.has("_route")) {
            currentInnerRoute = state.text("_route").trim('/')
        }
        // Fresh top-level content → the native host toolbar starts from scratch; the render below
        // republishes the new view's buttons through publishToolbar. A Replace of the current
        // form's slot (e.g. a server-driven view swap targeting the inner component) counts too.
        if (nativeToolbarHost && (target === contentPane || target === currentFormContainer)) {
            viewActions.clear()
        }
        // Already on the EDT (applyIncrement is invoked from a background() onOk hop), so render
        // synchronously — this lets navigate() detect afterwards whether the slot was replaced.
        val renderer = ComponentRenderer(this)
        // A ServerSide component's values may travel in the FRAGMENT state (IJ-05) — fold them in.
        val rendered = renderer.render(withFragmentState(component, state), state, data)
        // App-wide density (AppDto.density compact): the @Compact treatment on every view it draws
        if (session.compact) io.mateu.ijp.ui.PageLevel.compact(rendered)
        fill(target, rendered, add = action.equals("Add", ignoreCase = true))

        // First time this view's real content lands in its root slot — anything that isn't a bare
        // mediator shell (whose inner navigation is still coming) counts, so composed views like
        // wizards (no Page/Form/Crud in their tree) get placed too — tell the host whether it's a
        // Crud, so listings go to the bottom tool window and the rest to the central editor.
        if (!firstContentFired && target === contentPane && !ScreenShapes.isMediatorShell(component)) {
            firstContentFired = true
            onFirstContent?.invoke(ScreenShapes.containsCrud(component))
        }
    }

    /**
     * A Drawer/Dialog overlay: its content renders in a CHILD context (its own component state and
     * actions — like an embedded island), shown in a modeless [javax.swing.JDialog] anchored to the
     * side of the IDE window (the desktop stand-in for the web's slide-in panel). Esc or the window
     * close button dismiss without saving; the server closes it with `UICommand.closeModal(...)`.
     */
    /** The child context [overlayBody] built last (the overlay registered for the MCP server). */
    private var lastOverlayChild: AppContext? = null

    /** The `data` of the view on display, as its flows' conditions read it. */
    private val currentData = HashMap<String, Any?>()

    /** Overlays opened from an inline Dialog/Drawer node, by id, so a re-render doesn't stack copies. */
    private val inlineOverlaysOpen = HashSet<String>()

    /** A Dialog/Drawer met inside a component tree (not an Add fragment): open it unless already open. */
    fun openOverlayOnce(component: JsonNode, state: JsonNode, data: JsonNode) {
        // The overlay's OWN id first: the wrapping component id is a placeholder the server stamps
        // on every overlay, so keying by it would let one open drawer block all the others.
        val key = (io.mateu.ijp.ui.PageSlots.overlayKey(component) ?: component.text("id"))
            .ifBlank { component.path("metadata").text("headerTitle") }
        if (key.isNotBlank() && !inlineOverlaysOpen.add(key)) return
        openOverlay(component, state, data) { if (key.isNotBlank()) inlineOverlaysOpen.remove(key) }
    }

    /**
     * Builds an overlay's body in a fresh CHILD context. The overlay's `initialData` (e.g. the crud
     * edit drawer's field values) seeds the child's state when the fragment brings none.
     */
    private fun overlayBody(component: JsonNode, state: JsonNode, data: JsonNode, bind: (AppContext) -> Unit = {}): JComponent {
        val meta = component.path("metadata")
        val child = AppContext(session)
        lastOverlayChild = child
        bind(child)
        child.titleConsumer = {}
        child.opener = this
        if (data.isObject) data.properties().forEach { (k, v) -> child.currentData[k] = v }
        val panel = child.newSlot()
        child.contentPane = panel
        val initialData = meta.path("initialData")
        val effState = if ((state.isNull || state.isMissingNode || state.isEmpty) && initialData.isObject) initialData else state
        if (effState.isObject) effState.properties().forEach { (k, v) -> child.currentComponentState[k] = v }
        val renderer = ComponentRenderer(child)
        // Header/content/footer nest inside the Drawer's METADATA record (like Card), not children.
        panel.layout = java.awt.BorderLayout()
        meta.path("header").takeIf { it.isObject }?.let { panel.add(renderer.render(it, effState, data), java.awt.BorderLayout.NORTH) }
        meta.path("content").takeIf { it.isObject }?.let { panel.add(renderer.render(it, effState, data), java.awt.BorderLayout.CENTER) }
        meta.path("footer").takeIf { it.isObject }?.let { panel.add(renderer.render(it, effState, data), java.awt.BorderLayout.SOUTH) }
        val children = component.path("children")
        if (children.isArray) for (c in children) panel.add(renderer.render(c, effState, data), java.awt.BorderLayout.CENTER)
        // a blocking task started inside the overlay covers the overlay, not the page behind it
        return io.mateu.ijp.ui.blockable(child, javax.swing.JScrollPane(panel).apply { border = null })
    }

    private fun openOverlay(component: JsonNode, state: JsonNode, data: JsonNode, onClosed: () -> Unit = {}) {
        val meta = component.path("metadata")
        // The same overlay id re-sent while it is open (the crud edit drawer's "Save and next", its
        // error banner) REFRESHES the open window in place instead of stacking a duplicate. The
        // registry is session-wide: the re-send usually answers an action run from INSIDE the
        // overlay, i.e. from its child context, not from the context that opened it.
        val key = io.mateu.ijp.ui.PageSlots.overlayKey(component)
        if (key != null) {
            // false = that window is already gone (disposed, close event still pending): open anew.
            if (session.openOverlays[key]?.invoke(component, state, data) == true) return
        }
        // the overlay's own state: its initialData, then the updates aimed at it (LongTask steps)
        var overlayState: JsonNode = OverlayState.seed(state, meta)
        // a BOUND overlay (design A2): its Apply / Cancel are handled here, never sent. Apply writes
        // its state into THIS (the host's) under the bound path and leaves the host dirty.
        var closeOverlay: () -> Unit = {}
        val bind: (AppContext) -> Unit = { child ->
            val path = BoundOverlays.pathOf(meta)
            if (path != null) child.localAction = { actionId ->
                when (actionId) {
                    BoundOverlays.APPLY -> {
                        BoundOverlays.writeInto(currentComponentState, path, child.currentComponentState, mapper)
                        markUserEdit()
                        closeOverlay()
                        // the host shows the applied values — unless re-drawing it would reload
                        // islands holding edits of their own (they keep theirs until the Save)
                        if (loadedHostSaveIslands().isEmpty()) rerenderCurrentForm()
                        true
                    }
                    BoundOverlays.CANCEL -> { closeOverlay(); true }
                    else -> false
                }
            }
        }
        if (java.awt.GraphicsEnvironment.isHeadless()) {
            // no window can exist (a headless render probe or test): the overlay's body is drawn
            // into the content pane instead, so what it shows is still rendered and inspectable
            contentPane?.let { pane ->
                io.mateu.ijp.ui.DrawerChrome.header(meta, {}, {})?.let { pane.add(it) }
                pane.add(overlayBody(component, overlayState, data, bind))
                pane.revalidate()
            }
            return
        }
        if (disposed || session.isDisposed) return // closed while this answer was on its way
        val owner = contentPane?.let { javax.swing.SwingUtilities.getWindowAncestor(it) }
        var shown: JsonNode = component
        val dialog = javax.swing.JDialog(owner, OverlayState.title(meta, overlayState), java.awt.Dialog.ModalityType.MODELESS).also { io.mateu.ijp.ui.UiWindows.mark(it, session) }
        var overlayView: AppSession.OverlayView? = null
        val close: () -> Unit = { overlayView?.context?.overlayClosed(byUser = false); dialog.dispose() }
        // the user's own ways out (✕, Esc, a peer's link): what a flow in it waits for is called off
        val dismiss: () -> Unit = { overlayView?.context?.overlayClosed(byUser = true); dialog.dispose() }
        dialog.defaultCloseOperation = javax.swing.WindowConstants.DO_NOTHING_ON_CLOSE
        // the drawer's size (s/m/l/xl, or its width), stepped up by ⤢ (local, no round trip)
        var size = meta.text("size")
        fun drawerWidth(m: JsonNode): Int = com.intellij.util.ui.JBUI.scale(io.mateu.ijp.ui.DrawerChrome.widthPx(m.text("width"), size, owner?.width ?: 1200))
        fun place(m: JsonNode) {
            val w = drawerWidth(m)
            if (owner == null) { dialog.setSize(w, 600); return }
            if (m.text("position") == "bottom") {
                // a bottom drawer docks full width along the window's bottom edge
                val h = (owner.height / 2).coerceAtLeast(240)
                dialog.setBounds(owner.x + 10, owner.y + owner.height - h - 10, owner.width - 20, h)
                return
            }
            val h = (owner.height - 80).coerceAtLeast(300)
            dialog.setSize(minOf(w, owner.width - 20), h)
            val x = if (m.text("position") == "start") owner.x + 10 else owner.x + owner.width - dialog.width - 10
            dialog.setLocation(x, owner.y + 60)
        }
        fun chromeOf(m: JsonNode): JComponent? = io.mateu.ijp.ui.DrawerChrome.header(m,
            onMaximize = { size = io.mateu.ijp.ui.DrawerChrome.nextSize(size); place(shown.path("metadata")) },
            onPeer = { route -> dismiss(); openRoute(route) })
        closeOverlay = { close() }
        chromeOf(meta)?.let { dialog.contentPane.add(it, java.awt.BorderLayout.NORTH) }
        dialog.contentPane.add(overlayBody(component, overlayState, data, bind))
        // what the user sees in front of the page (read by the desktop MCP server)
        overlayView = lastOverlayChild?.let { AppSession.OverlayView(it, component) }
        overlayView?.let { session.overlayViews.add(it) }
        fun tracked(c: JsonNode) {
            overlayView?.component = c
            val previous = overlayView?.context
            lastOverlayChild?.let { overlayView?.context = it; if (previous != null && previous !== it) it.takeOver(previous) }
        }
        val refresh: (JsonNode, JsonNode, JsonNode) -> Boolean = { c, st, d ->
            if (!dialog.isDisplayable) {
                false
            } else {
                shown = c
                overlayState = OverlayState.seed(st, c.path("metadata"))
                dialog.title = OverlayState.title(c.path("metadata"), overlayState)
                dialog.contentPane.removeAll()
                chromeOf(c.path("metadata"))?.let { dialog.contentPane.add(it, java.awt.BorderLayout.NORTH) }
                dialog.contentPane.add(overlayBody(c, overlayState, d, bind))
                tracked(c)
                dialog.contentPane.revalidate()
                dialog.contentPane.repaint()
                true
            }
        }
        val updateState: (JsonNode) -> Unit = { st ->
            if (dialog.isDisplayable) {
                overlayState = OverlayState.merge(overlayState, st)
                dialog.title = OverlayState.title(shown.path("metadata"), overlayState)
                dialog.contentPane.removeAll()
                chromeOf(shown.path("metadata"))?.let { dialog.contentPane.add(it, java.awt.BorderLayout.NORTH) }
                dialog.contentPane.add(overlayBody(shown, overlayState, data, bind))
                tracked(shown)
                dialog.contentPane.revalidate()
                dialog.contentPane.repaint()
                OverlayState.closeAfterMillis(st)?.let { ms ->
                    javax.swing.Timer(ms.toInt()) { close() }.apply { isRepeats = false; start() }
                }
            }
        }
        if (key != null) session.openOverlays[key] = refresh
        if (key != null) session.overlayStateUpdaters[key] = updateState
        place(meta)
        session.pushOverlay({ overlayView?.context }, close)
        dialog.addWindowListener(object : java.awt.event.WindowAdapter() {
            override fun windowClosing(e: java.awt.event.WindowEvent) = dismiss()

            override fun windowClosed(e: java.awt.event.WindowEvent) {
                session.removeOverlay(close)
                overlayView?.let { session.overlayViews.remove(it) }
                // By value: a newer window under the same id may already have taken the slot.
                if (key != null) session.openOverlays.remove(key, refresh)
                if (key != null) session.overlayStateUpdaters.remove(key, updateState)
                onClosed()
            }
        })
        dialog.rootPane.registerKeyboardAction(
            { dismiss() },
            javax.swing.KeyStroke.getKeyStroke("ESCAPE"),
            JComponent.WHEN_IN_FOCUSED_WINDOW,
        )
        dialog.isVisible = true
    }

    /**
     * A wire Button pressed. One carrying a `route` (a RouteLink actionable — a YAML toolbar's «New»,
     * a welcome tile's «Open the Met») NAVIGATES there: its `actionId` only echoes the label, and run
     * as an action the server answered 403. A whole URL opens in the browser. Any other runs its action.
     */
    fun pressButton(
        actionId: String,
        route: String,
        parameters: Map<String, Any?> = emptyMap(),
        control: javax.swing.AbstractButton? = null,
        controlLabel: String? = null,
    ) {
        // `artworks/${'$'}{state.id}/edit`: resolved when PRESSED — the record's state arrives after the
        // toolbar was drawn (a `data:` source, __restdata__)
        val target = io.mateu.ijp.state.Expressions.interpolate(route, mapOf<String, Any?>("state" to currentComponentState, "appState" to appState)).trim()
        when {
            target.isEmpty() && control != null -> runPressed(actionId, parameters, control, controlLabel)
            target.isEmpty() -> runAction(actionId, parameters.ifEmpty { null })
            io.mateu.ijp.ui.RowOpen.isExternal(target) -> io.mateu.ijp.ui.SafeHtml.browse(target)
            else -> openRoute(target)
        }
    }

    /** Actions a pressed button started and whose run has not ended (EDT only). */
    private val pressedRuns = HashSet<String>()

    /**
     * The busy button (conformance/client/busy-button.json): a run started by pressing [control]
     * shows IntelliJ's spinner inside it with the action's `busyLabel` (else its own label; the
     * spinner alone for an icon-only one), keeps its width and accessible name, announces the busy
     * label once, and refuses a second press of the same action until the run ends — while the rest
     * of the view stays usable. Marked busy only once the request is on its way (after any question
     * runAction asks first), and put back however the run ends, even with the view closed.
     */
    private fun runPressed(actionId: String, parameters: Map<String, Any?>, control: javax.swing.AbstractButton, controlLabel: String?) {
        if (io.mateu.ijp.ui.BusyButtons.isBusy(control) || actionId in pressedRuns) return
        val presentation = busyPresentation(wireActionOf(actionId), controlLabel, pressed = true)
        pressedRuns.add(actionId)
        var ended = false
        runAction(actionId, parameters.ifEmpty { null }) {
            ended = true
            pressedRuns.remove(actionId)
            io.mateu.ijp.ui.BusyButtons.stopLater(control)
        }
        // ended already: refused or answered on the spot (a guard, a client flow) — no busy flash
        if (ended) return
        if (io.mateu.ijp.ui.BusyButtons.start(control, presentation)) {
            presentation.announce?.let { io.mateu.ijp.ui.announce(control, it, assertive = false) }
        }
    }

    /** The wire ActionDto of [actionId]: the view's own declaration, else the app's catalogue. */
    fun wireActionOf(actionId: String): JsonNode? =
        screen.actionOf(actionId) ?: ShellFlows.resolve(actionId, screen.actionDefs, session.actionCatalogue)

    /** Opens a route the way a server NavigateTo does (also the page header's previous/next
     *  record links). */
    /**
     * What this view's `[actionId]` request would carry, read NOW (route, consumed route, the
     * server-side type it is aimed at, the initiator, the state, the app state): a remembered
     * collection asks its own search for another page with it after the view moved on.
     */
    data class RequestSnapshot(
        val route: String, val consumedRoute: String, val serverSideType: String, val componentId: String,
        val state: Map<String, Any?>, val appState: Map<String, Any?>, val embeddedChrome: String?,
    )

    fun requestSnapshot(actionId: String): RequestSnapshot = RequestSnapshot(
        currentRoute, currentConsumedRoute,
        ActionTargets.of(
            screen.bubbles(actionId), currentServerSideType, currentRoute,
            orchestratorServerSideType, orchestratorComponentRoute, navigationServerSideType,
        ),
        currentComponentId, HashMap(currentComponentState), HashMap(appState), embeddedChrome,
    )

    /** Whether a record this view opens REPLACES it (no host opens it in a tab of its own). */
    val opensRecordsInPlace: Boolean
        get() = detailOpener == null && !(nativeToolbarHost && session.openViewHandler != null)

    /**
     * A sideways step (the automatic previous / next record): [route] replaces the record on screen
     * in THIS view, keeping the consumed route and the target it was navigated with when the route
     * stays under it (a crud record `/products/2` next to `/products/1`).
     */
    fun navigateSideways(route: String) {
        if (route.isBlank()) return
        val base = io.mateu.ijp.ui.Sideways.normalizeRoute(currentConsumedRoute)
        val under = currentConsumedRoute.isNotBlank() && base != "/" &&
            io.mateu.ijp.ui.Sideways.normalizeRoute(route).startsWith("$base/")
        SwingUtilities.invokeLater {
            if (under) navigate(route, currentConsumedRoute, navigationServerSideType.ifBlank { null }, "")
            else navigate(route, "", null, "")
        }
    }

    /** Opens [href] in THIS view, whatever hosts it (a Collection Detail list opening its record beside it). */
    fun navigateInPlace(href: String) {
        if (href.isBlank()) return
        SwingUtilities.invokeLater { navigate(href, "", null, "") }
    }

    /**
     * Before a navigation the user asked for (the breadcrumb's level switcher): when it replaces this
     * view and a tracked form holds unsaved changes, ask first — same dialog as a Cancel. True = go on.
     */
    fun confirmLeaveIfDirty(): Boolean {
        if (!(trackDirty && dirty) || !opensRecordsInPlace) return true
        val choice = JOptionPane.showOptionDialog(
            contentPane,
            "There are unsaved changes. Discard them?",
            "Unsaved Changes",
            JOptionPane.YES_NO_OPTION,
            JOptionPane.WARNING_MESSAGE,
            null,
            arrayOf("Discard changes", "Keep editing"),
            "Keep editing",
        )
        if (choice != JOptionPane.YES_OPTION) return false
        setDirtyState(false)
        return true
    }

    fun openRoute(href: String) {
        if (href.isBlank()) return
        SwingUtilities.invokeLater {
            // from an overlay that is gone: the page it opened from goes there
            holders.firstOrNull { it.flowSeat.closed }?.opener?.let { page -> page.openRoute(href); return@invokeLater }
            val opener = detailOpener
            when {
                // A hosted listing (bottom tool window): navigation targets open as a
                // detail — a central editor tab — never inside the listing panel.
                opener != null -> opener(href.trim('/'), href, "", "")
                // Any other hosted view: open through the host (auto-placement), so the
                // page gets its own tab instead of hijacking this one.
                nativeToolbarHost && session.openViewHandler != null ->
                    session.openViewHandler?.invoke(href.trim('/'), href, "", null, null)
                else -> navigate(href, "", null, "")
            }
        }
    }

    private fun handleCommand(cmd: JsonNode) {
        val type = cmd.text("type")
        val cmdData = cmd.path("data")
        when (type) {
            "SetWindowTitle" -> {
                val title = if (cmdData.isTextual) cmdData.asText() else cmdData.text("title")
                if (title.isNotBlank() && !title.startsWith("[")) setWindowTitle(title)
            }
            "NavigateTo" -> openRoute(if (cmdData.isTextual) cmdData.asText() else cmdData.text("href"))
            "RunAction" -> {
                // E.g. a row action's follow-up `search` that refreshes the listing in place.
                val actionId = cmdData.text("actionId")
                if (actionId.isNotBlank()) {
                    if (actionId == "search") {
                        currentComponentState.putIfAbsent("page", 0)
                        currentComponentState.putIfAbsent("size", 10)
                        currentComponentState.putIfAbsent("sort", emptyList<Any>())
                        currentComponentState.putIfAbsent("searchText", "")
                    }
                    val run = FlowSteps.active
                    SwingUtilities.invokeLater { runAction(actionId, null, silent = true, within = run) }
                }
            }
            // steps that wait, sent by an answer: they belong to no declared action
            FlowSteps.COMMAND -> runWaitingFlow(cmdData, "", null, silent = false, within = null, onDone = null)
            "MarkAsDirty" -> setDirtyState(true)
            "MarkAsClean" -> setDirtyState(false)
            "DispatchEvent" -> dispatchNamedEvent(cmdData)
            // UICommand.announce(text) / announceAssertive(text): tell assistive tech what happened.
            // Draws nothing — polite queues, assertive interrupts.
            "Announce" -> io.mateu.ijp.ui.PageSlots.announcementOf(cmdData)?.let { a ->
                SwingUtilities.invokeLater {
                    contentPane?.let { io.mateu.ijp.ui.announce(it, a.text, a.assertive) }
                }
            }
            // A Document (or a listing export): saved, opened with the OS viewer or printed.
            "DownloadFile" -> io.mateu.ijp.ui.Documents.planOf(cmdData, session.baseUrl)?.let { presentDocument(it) }
            // UICommand.print(): the rendered panel through the system print dialog.
            "Print" -> SwingUtilities.invokeLater {
                contentPane?.let { pane ->
                    runCatching { io.mateu.ijp.ui.Documents.printComponent(pane) }
                        .onFailure { showMessage(it.message ?: "Printing failed", "error") }
                }
            }
            "CloseModal" -> {
                // closeModal([eventName[, payload]]): close the topmost overlay, then emit the
                // named event so the host page can react (e.g. reload) — same contract as the web.
                if (isInTopOverlay()) flowSeat.closedByAnswer = true
                SwingUtilities.invokeLater { session.closeTopOverlay() }
                dispatchNamedEvent(cmdData)
            }
            // A live header value (the business date…) changes everywhere the session shows it.
            "UpdateHeaderValue" -> {
                val id = cmdData.text("id")
                if (id.isNotBlank()) SwingUtilities.invokeLater { session.updateHeaderValue(id, cmdData.text("value")) }
            }
            // Progress / NotificationsChanged: read off the whole increment by applyIncrement (the
            // task center and the inbox), nothing to do per command.
            // PushStateToHistory: no browser history on desktop.
        }
    }

    // ── tasks and notices ──────────────────────────────────────────────────────────────
    /** Set (EDT) while a streamed action's increment is applied: Retry runs that action again. */
    private var streamRetry: (() -> Unit)? = null

    /** What a blocking task is doing to this view (painted by [io.mateu.ijp.ui.blockable]). */
    val viewBlock = ViewBlock()

    /** Told (EDT) whenever [viewBlock] changes. */
    var onViewBlockChanged: (() -> Unit)? = null

    /** The stream that fed these tasks is gone: they go on in Background Tasks, the view is free. */
    private fun releaseView(taskIds: Collection<String>) {
        if (viewBlock.release(taskIds)) onViewBlockChanged?.invoke()
    }

    /** The overlay's "Move to background": the task keeps running, the view is usable again. */
    fun moveBlockingTaskToBackground(taskId: String) {
        if (viewBlock.moveToBackground(taskId)) onViewBlockChanged?.invoke()
    }

    /** The overlay's Cancel: the overlay goes when the server answers that it has stopped. */
    fun cancelBlockingTask(taskId: String) {
        viewBlock.task(taskId)?.let { cancelTask(it) }
    }

    /** Runs one of a message's / finished task's actions: a route navigates, an action id runs here. */
    fun runNoticeAction(action: NoticeAction) {
        val route = action.route
        if (route != null) {
            openRoute(route)
            return
        }
        action.actionId?.let { runAction(it, action.parameters) }
    }

    /** Asks the server to stop a task the caller owns (`_progress-cancel`); its answer is applied. */
    private fun cancelTask(task: ProgressTask) {
        val route = currentRoute
        val consumed = currentConsumedRoute
        val sst = currentServerSideType
        session.executor.submit {
            val answer = runCatching {
                apiClient.runAction(
                    route, consumed, ProgressTasks.CANCEL_ACTION, sst, task.taskId,
                    emptyMap(), appState, ProgressTasks.cancelParameters(task),
                )
            }.onFailure { println("[Mateu] cancel of task ${task.taskId} failed: ${it.message}") }.getOrNull()
            if (answer != null) SwingUtilities.invokeLater { applyIncrement(answer) }
        }
    }

    // ── documents ──────────────────────────────────────────────────────────────────────
    /** Fetches the document off the EDT, then opens/prints it (a viewer type shown inline) or saves it. */
    private fun presentDocument(plan: io.mateu.ijp.ui.Documents.Plan) {
        Thread({
            val bytes = runCatching { io.mateu.ijp.ui.Documents.bytesOf(plan) }
            SwingUtilities.invokeLater {
                bytes.onFailure { showMessage(it.message ?: "The document could not be fetched", "error") }
                bytes.onSuccess { content ->
                    if (io.mateu.ijp.ui.Documents.opensWithOs(plan)) {
                        val file = io.mateu.ijp.ui.Documents.tempFileOf(plan, content)
                        if (!io.mateu.ijp.ui.Documents.openWithOs(file, plan.print)) saveDocument(plan, content)
                    } else {
                        saveDocument(plan, content)
                    }
                }
            }
        }, "mateu-document").apply { isDaemon = true }.start()
    }

    private fun saveDocument(plan: io.mateu.ijp.ui.Documents.Plan, content: ByteArray) {
        val chooser = javax.swing.JFileChooser().apply {
            dialogTitle = plan.filename
            selectedFile = java.io.File(plan.filename)
        }
        if (chooser.showSaveDialog(contentPane) != javax.swing.JFileChooser.APPROVE_OPTION) return
        runCatching { chooser.selectedFile.writeBytes(content) }
            .onFailure { showMessage(it.message ?: "The document could not be saved", "error") }
    }

    // ── server-side component loading ──────────────────────────────────────────────────
    /**
     * Runs [action] once [slot] is first on screen (a lazy island in a tab not selected yet, a folded
     * panel). Headless (a render probe, a test) nothing is ever "showing": it runs at once.
     */
    private fun whenFirstShown(slot: JComponent, action: () -> Unit) {
        if (java.awt.GraphicsEnvironment.isHeadless()) { action(); return }
        var done = false
        val listener = object : java.awt.event.HierarchyListener {
            override fun hierarchyChanged(e: java.awt.event.HierarchyEvent) {
                if (done || (e.changeFlags and java.awt.event.HierarchyEvent.SHOWING_CHANGED.toLong()) == 0L || !slot.isShowing) return
                done = true
                slot.removeHierarchyListener(this)
                SwingUtilities.invokeLater { action() }
            }
        }
        slot.addHierarchyListener(listener)
        // the slot is put on screen LATER (the renderer returns it): check once it is placed
        SwingUtilities.invokeLater {
            if (!done && slot.isShowing) { done = true; slot.removeHierarchyListener(listener); action() }
        }
    }

    fun loadServerSideComponent(sscNode: JsonNode): JComponent {
        val container = newSlot()
        val id = sscNode.text("id")
        registerComponent(id, container)

        val route = sscNode.text("route")
        val serverSideType = sscNode.text("serverSideType")
        captureComponentContext(sscNode, serverSideType)

        val children = sscNode.path("children")
        if (children.isArray && !children.isEmpty) {
            val firstChild = children.get(0)
            val firstChildIsApp = firstChild.text("type") == "ClientSide" &&
                firstChild.path("metadata").text("type") == "App"

            if (firstChildIsApp) {
                val meta = firstChild.path("metadata")
                val homeRoute = meta.text("homeRoute")
                val homeConsumedRoute = meta.text("homeConsumedRoute")
                val homeSST = meta.text("homeServerSideType", meta.text("serverSideType"))
                val embedded = sscNode.path("initialData").has("_embeddedMediator") || route.contains("_embeddedMediator")
                if (embedded) {
                    // An `@Inline` embedded orchestrator island (e.g. the check-in cardex): render it in
                    // its OWN context/container so it doesn't hijack the parent view. Keep its load
                    // failures silent (they must not pop dialogs over the host form).
                    val island = AppContext(session)
                    island.contentPane = container
                    island.silentErrors = true
                    // An island's SetWindowTitle must not leak to the navigator tool window.
                    island.titleConsumer = {}
                    adoptIsland(island, container)
                    // A level / orchestrator island taking part in this view's save (`_hostSave`, design
                    // A2/A5): remembered, and its first load starts from its initialData.
                    val initialData = sscNode.path("initialData")
                    island.hostSaveKey = HostSaveIslands.keyOf(initialData, route)
                    if (island.hostSaveKey != null && initialData.isObject) {
                        @Suppress("UNCHECKED_CAST")
                        island.pendingInitialState = mapper.convertValue(initialData, Map::class.java) as Map<String, Any?>
                    }
                    if (homeRoute.isNotBlank() || homeSST.isNotBlank()) {
                        val load = { island.navigate(homeRoute, homeConsumedRoute, homeSST, "") }
                        // `_lazy=1` (a lazy tab's level, an ON_OPEN subresource): loaded once shown
                        if (HostSaveIslands.isLazy(route)) whenFirstShown(container, load) else load()
                    }
                } else {
                    if (id.isNotBlank()) currentComponentId = id
                    if (serverSideType.isNotBlank()) currentServerSideType = serverSideType
                    if (homeRoute.isNotBlank() || homeSST.isNotBlank()) {
                        navigate(homeRoute, homeConsumedRoute, homeSST, "")
                    }
                }
            } else {
                if (id.isNotBlank()) currentComponentId = id
                if (serverSideType.isNotBlank()) currentServerSideType = serverSideType

                val initialData = sscNode.path("initialData")
                if (initialData.isObject) {
                    currentComponentState = HashMap()
                    initialData.properties().forEach { (k, v) -> currentComponentState[k] = v }
                }
                applyRules() // initial pass (needs the hydrated state): conditional visibility etc.
                val state = sscNode.path("initialData")
                val triggers = sscNode.path("triggers")
                currentFormChildren = children
                currentFormContainer = container
                currentFieldErrors.clear()
                // timed OnLoad/OnSuccess: armed on a NEW screen only — a same-screen re-render (what
                // a refresh answers) must not re-arm the OnLoads, or every round would add a loop
                val fresh = freshScreen
                freshScreen = false
                polling.enterScreen("${serverSideType.ifBlank { currentServerSideType }}|${route.ifBlank { currentRoute }}", triggers, fresh)
                // A composed page (wizard, dashboard, welcome, item overview…) has a plain layout at
                // its root, with no gutter of its own: it touched the window's edges.
                if (io.mateu.ijp.ui.PageChrome.padsAsPage(sscNode)) {
                    container.border = com.intellij.util.ui.JBUI.Borders.empty(io.mateu.ijp.ui.PageChrome.GUTTER)
                }
                SwingUtilities.invokeLater {
                    // Several plain islands share this context, and their bodies are put LATER: by
                    // then the context points at the LAST island loaded. Re-aim it at this one, so
                    // its listing registers for, and its OnLoad search runs as, THIS island — three
                    // listings on one page all searched as the last and only it got rows.
                    if (id.isNotBlank()) currentComponentId = id
                    if (serverSideType.isNotBlank()) currentServerSideType = serverSideType
                    currentIslandId = id.ifBlank { null }
                    try {
                        putChildren(container, ComponentRenderer(this), children, state, state)
                    } finally {
                        currentIslandId = null
                    }
                    // the island's own crud moved currentComponentId to its "crud" id while rendering
                    if (id.isNotBlank()) currentComponentId = id
                    if (serverSideType.isNotBlank()) currentServerSideType = serverSideType
                    if (triggers.isArray) fireOnLoadTriggers(triggers)
                }
            }
            return container
        }

        container.add(loadingLabel())
        val prevRoute = currentRoute
        val prevConsumedRoute = currentConsumedRoute
        val prevSst = currentServerSideType
        val prevId = currentComponentId
        currentRoute = route
        currentServerSideType = serverSideType
        currentComponentId = id.ifBlank { currentComponentId }

        background(
            work = {
                apiClient.runAction(
                    route, currentConsumedRoute, "", serverSideType,
                    id.ifBlank { "ux_main" }, emptyMap(), appState, emptyMap(), embeddedChrome,
                )
            },
            onOk = { increment ->
                val fragments = increment.path("fragments")
                if (fragments.isArray && !fragments.isEmpty) {
                    val frag = fragments.get(0)
                    val renderer = ComponentRenderer(this)
                    val rendered = renderer.render(frag.path("component"), frag.path("state"), frag.path("data"))
                    fill(container, rendered, add = false)
                }
                val messages = increment.path("messages")
                if (messages.isArray) {
                    for (msg in messages) {
                        val text = msg.text("text")
                        if (text.isNotBlank()) showMessage(text, msg.text("variant", "info"), msg.text("title"))
                    }
                }
            },
            onErr = {
                currentRoute = prevRoute
                currentConsumedRoute = prevConsumedRoute
                currentServerSideType = prevSst
                currentComponentId = prevId
                fill(container, JLabel(plain("Load failed: ${it.message}")), add = false)
            },
        )
        return container
    }

    /** Must run on the EDT (state already seeded). Fires OnLoad actions such as the Crud `search`. */
    private fun fireOnLoadTriggers(triggers: JsonNode) {
        for (trigger in triggers) {
            if (trigger.text("type").equals("OnLoad", ignoreCase = true)) {
                if (PollingScheduler.isTimedOnLoad(trigger)) continue // delayed: the polling scheduler owns it
                val actionId = trigger.text("actionId")
                if (actionId.isNotBlank()) {
                    if (actionId == "search") seedSearchState()
                    // OnLoad triggers are background hydration/search — a failure logs, never a dialog.
                    runAction(actionId, null, silent = true)
                }
            }
        }
        registerCustomEventTriggers(triggers)
    }

    private fun seedSearchState() {
        currentComponentState.putIfAbsent("page", 0)
        currentComponentState.putIfAbsent("size", 10)
        currentComponentState.putIfAbsent("sort", emptyList<Any>())
        currentComponentState.putIfAbsent("searchText", "")
    }

    /** `@SubscribeTo` / OnCustomEvent triggers → the session event bus: when the named event fires
     *  (a `DispatchEvent`/`closeModal(eventName)` from any view), run the trigger's action with the
     *  payload as parameters. Re-registered per component load (old subscriptions dropped). */
    internal fun registerCustomEventTriggers(triggers: JsonNode) {
        session.unsubscribeAll(this)
        autoSaveActionId = null
        if (!triggers.isArray) return
        for (trigger in triggers) {
            if (trigger.text("type").equals("AutoSave", ignoreCase = true)) {
                autoSaveActionId = trigger.text("actionId").ifBlank { "save" }
                autoSaveDebounceMillis = trigger.path("debounceMillis").asInt(800).coerceAtLeast(100)
                continue
            }
            if (!trigger.text("type").equals("OnCustomEvent", ignoreCase = true)) continue
            val eventName = trigger.text("eventName")
            val actionId = trigger.text("actionId")
            if (eventName.isBlank() || actionId.isBlank()) continue
            // COMPONENT scope: only react to events stamped with the expected emitter (__source).
            val scope = trigger.text("source").uppercase()
            val from = trigger.text("from")
            session.subscribe(this, eventName) { payload ->
                if (scope == "COMPONENT" && from.isNotBlank() && payload?.path("__source")?.asText("") != from) return@subscribe
                val params: Map<String, Any?> = if (payload != null && payload.isObject) {
                    @Suppress("UNCHECKED_CAST")
                    mapper.convertValue(payload, Map::class.java) as Map<String, Any?>
                } else if (payload != null && !payload.isNull && !payload.isMissingNode) {
                    // one value and not an object: the web's `value`
                    mapOf("value" to mapper.convertValue(payload, Any::class.java))
                } else {
                    emptyMap()
                }
                // it runs later, but still as part of the flow that sent the event (a self-call must end)
                val run = FlowSteps.active
                SwingUtilities.invokeLater { runAction(actionId, params, silent = true, origin = io.mateu.ijp.api.ActionOrigin.EVENT, within = run) }
            }
        }
    }

    /** DispatchEvent / CloseModal(eventName) payload → the session bus (no-op without eventName). */
    private fun dispatchNamedEvent(cmdData: JsonNode) {
        val eventName = cmdData.text("eventName")
        if (eventName.isBlank()) return
        var payload = cmdData.path("payload").let { if (it.isMissingNode || it.isNull) cmdData.path("detail") else it }
        // Only object payloads get the __source stamp, so legacy events keep their shape.
        if (payload.isObject && emitsName.isNotBlank()) {
            payload = (payload.deepCopy() as com.fasterxml.jackson.databind.node.ObjectNode).put("__source", emitsName)
        }
        session.dispatchEvent(eventName, if (payload.isMissingNode || payload.isNull) null else payload)
    }

    // ── misc ─────────────────────────────────────────────────────────────────────────
    private fun loadingLabel(): JComponent = JLabel("Loading…")

    /** [callback], called at most once (the first answer wins). */
    private fun once(callback: (ActionOutcome) -> Unit): (ActionOutcome) -> Unit {
        var called = false
        return { outcome -> if (!called) { called = true; callback(outcome) } }
    }

    private fun background(work: () -> JsonNode, onOk: (JsonNode) -> Unit, onErr: (Throwable) -> Unit) {
        session.executor.submit {
            try {
                val result = work()
                SwingUtilities.invokeLater { runCatching { onOk(result) }.onFailure { it.printStackTrace(); showError("Render failed: ${it.message}") } }
            } catch (t: Throwable) {
                SwingUtilities.invokeLater {
                    // a stale-screen refusal already showed its own notice (with Reload): run the
                    // caller's cleanup, but without a second, generic error
                    if (t is io.mateu.ijp.api.StaleScreenException) {
                        suppressErrors = true
                        try { onErr(t) } finally { suppressErrors = false }
                    } else {
                        onErr(t)
                    }
                }
            }
        }
    }

    private fun showMessage(text: String, variant: String, title: String = "", undo: Pair<String, () -> Unit>? = null) {
        if (silentErrors) { println("[Mateu] $variant: $text"); return }
        // The IDE way: non-blocking balloons through the host's Notifications channel.
        session.notifier?.let { it(title.ifBlank { null }, text, variant, undo); return }
        val type = when (variant) {
            "error" -> JOptionPane.ERROR_MESSAGE
            "warning" -> JOptionPane.WARNING_MESSAGE
            else -> JOptionPane.INFORMATION_MESSAGE
        }
        if (undo != null) {
            // Dialog fallback (standalone probes): offer the undo as a second option.
            val choice = JOptionPane.showOptionDialog(
                session.frame, text, "Mateu", JOptionPane.YES_NO_OPTION, type, null,
                arrayOf("OK", undo.first), "OK",
            )
            if (choice == JOptionPane.NO_OPTION) undo.second()
            return
        }
        JOptionPane.showMessageDialog(session.frame, text, "Mateu", type)
    }

    /** True while a stale-screen failure's cleanup runs: its generic error is not shown. */
    private var suppressErrors = false

    /** The loaded view's own action ids (LeaveActions: a wizard advertises `next`). */
    private var currentActionIds: List<String> = emptyList()

    private fun showError(message: String?) {
        if (suppressErrors) return
        if (silentErrors) { println("[Mateu] error: $message"); return }
        session.notifier?.let { it(null, message ?: "Error", "error", null); return }
        JOptionPane.showMessageDialog(session.frame, message ?: "Error", "Error", JOptionPane.ERROR_MESSAGE)
    }

}
