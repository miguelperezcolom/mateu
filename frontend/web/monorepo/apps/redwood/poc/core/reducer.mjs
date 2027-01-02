import { HOST_ID, collectFields } from './tree.mjs'
import { fieldErrorTargetOf } from '../restSources.mjs'
import { chromeText } from '../i18n.mjs'
import { findByType, findFirst, pageListingNodeOf, nestedListingTriggersOf } from './listing.mjs'
import { applyOverlayEvent } from './rowEditor.mjs'
import { kanbanTriggersOf } from './kanban.mjs'
import { literalText, setAppScope } from './content.mjs'
import { setAppPageWidth } from './overviews.mjs'
// Part of the Redwood core (reduceContexts.mjs re-exports every piece): the reducer: increments → contexts/stack/shell, mediators, overlays.

/** OnLoad triggers of the context (e.g. the listing fires 'search' on load). */
export function onLoadTriggers(ctx) {
  const ids = ((ctx && ctx.tree && ctx.tree.triggers) || [])
    // the ones with a delay (periodic refresh) are scheduled by polling.mjs, not launched now
    .filter((t) => t.type === 'OnLoad' && t.actionId && !(t.timeoutMillis > 0))
    .map((t) => t.actionId)
  // a listing reading its rows from a REST source (rowsSource) loads them on opening, as the web's
  // mateu-table-crud does — a YAML listing carries no OnLoad trigger of its own
  // (the PAGE's listing: one nested in a templated page's content is loaded on its own, below)
  const own = ctx && ctx.tree ? pageListingNodeOf(ctx.tree) : null
  if (ids.indexOf('search') < 0 && own && own.metadata && !!own.metadata.rowsSource) {
    ids.push('search')
  }
  // the listings nested in a templated page's content: each loads its rows on opening, kept apart
  // …and so do the live kanban boards (their items: restSources.mjs kanbanAnswerOf)
  return ids.concat(nestedListingTriggersOf(ctx), kanbanTriggersOf(ctx))
}

// ── TAB PATHS (@Tab(key)): pinned by conformance/client/tab-paths.json, the same rule as libs/mateu
// tabRoutes.ts. The keys are a SUFFIX of the record level, outermost first — /hotels/42/conditions/prices
// opens `conditions` in the outer strip and `prices` in the strip that tab holds. A strip knows its own
// keys and its `ancestors`: the keys of the tabs holding it, outermost first (one without a key skipped).

const tabSegmentsOf = (pathname) => String(pathname || '').split('?')[0].split('#')[0].split('/').filter((s) => s.length > 0)
const keyedTabs = (keys) => (keys || []).filter((k) => !!k)

/** `ancestors` sits in `segments` ending right before `at` (exclusive). */
function tabPrecededBy(segments, at, ancestors) {
  if (at - ancestors.length < 0) return false
  for (let i = 0; i < ancestors.length; i++) {
    if (segments[at - ancestors.length + i] !== ancestors[i]) return false
  }
  return true
}

/** Where the strip's tab suffix starts in `segments` (the whole length when the path has none). */
function tabSuffixStart(segments, ancestors, keys) {
  for (let i = segments.length - 1; i >= 0; i--) {
    if (keys.includes(segments[i]) && tabPrecededBy(segments, i, ancestors)) return i - ancestors.length
  }
  if (ancestors.length) {
    for (let end = segments.length; end >= ancestors.length; end--) {
      if (tabPrecededBy(segments, end, ancestors)) return end - ancestors.length
    }
  }
  return segments.length
}

/** The index of the strip's tab the path names — the key ending the LAST `ancestors + key` — or -1. */
export function tabPathIndex(pathname, ancestors, keys) {
  const segments = tabSegmentsOf(pathname)
  const outer = keyedTabs(ancestors)
  for (let i = segments.length - 1; i >= 0; i--) {
    const index = (keys || []).findIndex((key) => !!key && key === segments[i])
    if (index >= 0 && tabPrecededBy(segments, i, outer)) return index
  }
  return -1
}

/**
 * The path that opens `key` of a strip held by the tabs `ancestors`: what comes before the strip's
 * tab suffix, then the ancestors, then the key (a deeper key goes with the one it replaces).
 */
export function tabPathRoute(pathname, ancestors, keys, key) {
  const segments = tabSegmentsOf(pathname)
  const outer = keyedTabs(ancestors)
  const start = tabSuffixStart(segments, outer, keyedTabs(keys))
  return '/' + [...segments.slice(0, start), ...outer, key].join('/')
}

/** A strip held by no keyed tab: /vcns/7/subnets → /vcns/7/gateways. */
export function tabRoutePath(pathname, keys, key) {
  return tabPathRoute(pathname, [], keys, key)
}

// ── NESTED APPS: the master of a record with tabs that are pages (P1) ─────────────────────────
//
// A route with CHILDREN in routes.yaml (`customers/:customerId` → orders, addresses…) is painted by
// an @App(TABS) whose content is the tab. On the wire it arrives as a TOP-level ClientSide App
// — just like the bootstrap App —, and treating it as the shell clobbered it and left the content
// blank. A nested App is CONTENT: a LEVEL (title, tabs, «← parent») over the
// screen that fills its slot. There is one tab bar per level.

/** If the fragment is a NESTED App (not the shell, not a mediator), its level; otherwise, null. */
export function appLevelOf(fragment, shellServerSideType, requestedRoute = '') {
  const c = fragment && fragment.component
  const md = c && c.metadata
  if (!c || c.type !== 'ClientSide' || !md || md.type !== 'App') return null
  if (md.variant === 'MEDIATOR') return null
  if (shellServerSideType && md.serverSideType === shellServerSideType) return null
  // an App with no slot to fill (its home is itself) is a shell, not a level
  if (!md.homeServerSideType || md.homeServerSideType === md.serverSideType) return null
  const path = (r) => String(r || '').split('?')[0].replace(/\/+$/, '')
  const requested = path(requestedRoute || md.homeRoute)
  const tabs = (md.menu || [])
    .filter((o) => o && !o.separator && (o.route || o.path))
    .map((o) => ({ id: o.route || o.path, label: o.label || '', route: o.route || o.path }))
  // the active tab: the one with the longest route that is a prefix of what was requested (a record
  // inside the tab's crud stays on that tab)
  const pick = (target) => {
    let found = ''
    for (const tab of tabs) {
      const r = path(tab.route)
      if ((target === r || target.startsWith(r + '/')) && r.length > path(found).length) found = tab.route
    }
    return found
  }
  // …or, with the master requested on its own (/customers/3), its home's: the default tab
  const selected = pick(requested) || pick(path(md.homeRoute))
  return {
    id: 'mateuAppTabs-' + path(md.route).replace(/[^a-zA-Z0-9]/g, '_'),
    title: md.title || '',
    route: md.route || '',
    serverSideType: md.serverSideType,
    tabs,
    // a single visible tab is not a choice: no bar (the route is kept)
    showTabs: tabs.length > 1,
    selected,
    backRoute: md.backRoute || '',
    backLabel: md.backLabel || '',
    actions: (md.contextActions || []).map((a) => ({ id: a.actionId, label: a.label })),
    home: { route: md.homeRoute, consumedRoute: md.homeConsumedRoute, serverSideType: md.homeServerSideType },
  }
}

/**
 * Splits the NESTED Apps off the increment: returns the increment without them (so the reducer
 * does not take them for the shell) and their levels, in order.
 */
export function splitNestedApps(increment, shellServerSideType, requestedRoute) {
  const levels = []
  const fragments = []
  for (const fr of (increment && increment.fragments) || []) {
    const level = appLevelOf(fr, shellServerSideType, requestedRoute)
    if (level) levels.push(level)
    else fragments.push(fr)
  }
  return { increment: { ...(increment || {}), fragments }, levels }
}

/** A mediator App of a crud mounted at the ROOT: what it consumes is "" by both accounts. */
const atMountRoot = (md) => md.homeConsumedRoute === '' && md.rootRoute === ''

/** If the context is a MEDIATOR (ServerSide → child App), the info to load its content. */
export function mediatorOf(ctx) {
  const tree = ctx?.tree
  if (tree?.type !== 'ServerSide') return null
  const child = (tree.children || [])[0]
  const md = child?.metadata
  if (md?.type !== 'App') return null
  return {
    // homeConsumedRoute BEFORE rootRoute: in a deep-link to a sub-route (a process's
    // detail) `rootRoute` is the WHOLE route that was requested, whereas what the mediator
    // consumed is its own route (`/workflow/processes`). Sending the whole one as consumedRoute
    // makes the server serve the crud's default view: you came in through a process's link
    // and the listing appeared. On a menu option (the crud's root) both are the same.
    // …and when both say "" (a crud mounted at the ROOT, @UI("")), what is consumed is the root:
    // not the state's _route, which in a deep-link is the record (/P-001)
    rootRoute: md.homeConsumedRoute || md.rootRoute || (atMountRoot(md) ? '' : ctx.state?._route) || '',
    rootKnown: !!(md.homeConsumedRoute || md.rootRoute) || atMountRoot(md),
    homeRoute: md.homeRoute ?? '',
    serverSideType: md.homeServerSideType ?? md.serverSideType,
    variant: md.variant,
  }
}

export const metaOf = (fr) => fr.component?.metadata || {}

/** A surface's state with the INITIAL VALUES of its fields (FormField.initialValue) that
 *  have no value yet: the web renderer falls back to that value when the state lacks the key, and here
 *  it is seeded into the state so it is painted AND travels in the next action. */
export function withInitialValues(tree, state) {
  const out = { ...(state || {}) }
  if (!tree) return out
  for (const f of collectFields(tree)) {
    if (f.initialValue != null && !(f.fieldId in out)) out[f.fieldId] = f.initialValue
  }
  return out
}

export let overlaySeq = 0
/** Builds an overlay context (drawer/dialog) from an Add fragment. */
export function buildOverlay(fr, opener) {
  const md = metaOf(fr)
  const id = 'overlay-' + ++overlaySeq
  // An EMBEDDED form (EmbeddedView: a reservation's «Cancel booking») arrives as its own
  // ServerSide in md.content, with ITS state (initialData), ITS title (its Page's) and
  // ITS actions: it is the overlay's surface.
  const surface = md.content && md.content.type === 'ServerSide' ? md.content : null
  const filled = (o) => (o && typeof o === 'object' && Object.keys(o).length ? o : null)
  const surfacePage = surface ? findByType(surface, 'Page') : null
  return {
    id,
    kind: 'drawer',
    tree: fr.component, // the whole tree — md.content carries the content (Card pattern)
    surface,
    state: withInitialValues(surface || fr.component, filled(md.initialData) || filled(fr.state) || (surface && filled(surface.initialData)) || {}),
    title: md.headerTitle || md.title || (surfacePage && surfacePage.metadata.title)
      || (md.type === 'ActionPanel' && md.overlay ? md.label : '') || '',
    subtitle: md.subtitle,
    position: md.position || 'end',
    width: md.width,
    size: md.size,
    dirty: false,
    // whoever opened it: the overlay's value-changed/data-changed go to it (applyOverlayEvent)
    opener: opener || HOST_ID,
  }
}

/** The page's own content slot as the web renderer names it: the .NET/Python servers up to
 *  3.0-beta.67 aim an answer to a request with no initiator at it (Java echoes the empty initiator)
 *  and the web client's expander still does. No surface of ours carries that id. */
export const MAIN_SLOT_ID = 'ux_main'

/** Resolves which registry key a target goes to: echo of the initiator; ''/null/'ux_main' → host. */
export const resolveTarget = (contexts, t) => {
  if (t == null || t === '') return HOST_ID
  if (contexts[t]) return t
  // echo of an already registered component id (e.g. SSE answering to the tree's uuid, or an
  // overlay's embedded form, which answers to ITS id)
  const byTreeId = Object.keys(contexts).find((k) => contexts[k].tree?.id === t || contexts[k].surface?.id === t)
  if (byTreeId) return byTreeId
  // the page's content slot: before, it became an island context nothing paints — a blank screen
  return t === MAIN_SLOT_ID ? HOST_ID : t
}

/** Which context a MarkAsClean / MarkAsDirty is about: its target (a context id, or the tree id a
 *  context answers to), else the surface that launched the request (opts.initiator), else — no
 *  target and no initiator — the page, like any command with an empty target (R-7: the page's
 *  MarkAsDirty used to land nowhere). */
function markTargetOf(contexts, t, refreshed, opts) {
  if (t && contexts[t]) return t
  const launched = refreshed[opts.initiator] || opts.initiator
  if (launched) return launched
  if (t) {
    const resolved = resolveTarget(contexts, t)
    return contexts[resolved] ? resolved : undefined
  }
  return HOST_ID
}

/**
 * A message's `fieldErrors` against the forms on screen (an open overlay's first): what each field
 * says, and the notice's text — its title (else «there are errors»), what the message says besides,
 * and «Label: what is wrong». Null when no form has any of those fields: then it is a message like
 * any other (its text says it all).
 */
export function refusedByTheForm(message, reg) {
  const errors = message && message.fieldErrors
  if (!errors || !Object.keys(errors).length || !reg || !reg.contexts) return null
  const overlays = (reg.stack || []).filter((id) => id !== HOST_ID).reverse()
  for (const ctxId of [...overlays, ...Object.keys(reg.contexts).filter((id) => !overlays.includes(id))]) {
    const ctx = reg.contexts[ctxId]
    if (!ctx || !ctx.tree) continue
    const labels = {}
    for (const f of collectFields(ctx.tree)) labels[f.fieldId] = f.label || f.fieldId
    const ids = Object.keys(labels)
    const targets = Object.entries(errors).map(([name, said]) => [fieldErrorTargetOf(name, ids), name, String(said)])
    if (!targets.some(([id]) => id)) continue
    const messages = {}
    for (const [id, , said] of targets) if (id) messages[id] = said
    const besides = message.text && message.text !== Object.values(errors).join('\n') ? message.text : ''
    const lines = targets.map(([id, name, said]) => (id ? labels[id] : name) + ': ' + said).join('; ')
    return {
      text: (message.title || chromeText('validationErrors')) + ' — ' + (besides ? besides + ' — ' : '') + lines,
      fields: { missing: Object.keys(messages), messages, inOverlay: overlays.includes(ctxId) },
    }
  }
  return null
}

/**
 * THE REDUCER. reg = { contexts, stack, shell }; returns the NEW reg + the effects VB
 * applies. Pure and immutable with structural sharing: only the touched entries change ref.
 * opts.initiator = contextId of the surface that launched the request (for commands without a target,
 * like the save-in-drawer's MarkAsClean).
 */
const mergedAppScope = (kept, sent) => (sent && typeof sent === 'object' && !Array.isArray(sent)
  ? { ...(kept || {}), ...sent } : kept || null)

export function reduceContexts(reg, increment, opts = {}) {
  const contexts = { ...reg.contexts }
  const stack = [...reg.stack]
  // an overlay refreshed IN PLACE gets a new context id: old id → new, so a command of the same
  // increment aimed at the old one (the MarkAsClean of «Save and next») still lands on it
  const refreshed = {}
  let shell = reg.shell || null
  const effects = {
    toasts: [],
    banners: increment.banners || [],
    navigate: null,
    urlPush: null,
    download: null,
    downloads: [], // every DownloadFile of the increment (download = the last one, compat)
    print: false, // UICommand.print: print the current page (files.printPage)
    runActions: [],
    docTitle: null,
    // UICommand.announce / announceAssertive: what assistive tech is told (a11y.mjs live regions);
    // nothing is drawn — [{ text, assertive }]
    announcements: [],
    events: [], // bus @SubscribeTo: [{ name, detail }]
    headerValues: [], // UICommand.updateHeaderValue: [{ id, value }] (appExtras.mjs)
  }

  for (let m of increment.messages || []) {
    // a message naming fields (`fieldErrors`): the form that asked says each in its place
    // (files.mjs applyDomEffects) and the notice lists them with their labels
    const refused = refusedByTheForm(m, reg)
    if (refused) {
      effects.refused = refused.fields
      m = { ...m, text: refused.text, title: undefined, variant: m.variant || 'error' }
    }
    // what the message offers: its `actions` (Undo is one of them, style `undo`); an older server
    // sends only the undo* fields — the same action
    const actions = (Array.isArray(m.actions) ? m.actions : [])
      .filter((a) => a && (a.actionId || a.route))
      .map((a) => ({ label: a.label || '', actionId: a.actionId || '', parameters: a.parameters || {}, route: a.route || '', style: a.style || '' }))
    if (!actions.length && m.undoActionId) actions.push({ label: m.undoLabel || '', actionId: m.undoActionId, parameters: m.undoParameters || {}, route: '', style: 'undo' })
    const undo = actions.find((a) => a.style === 'undo' && a.actionId)
    effects.toasts.push({
      text: m.text || m.title, variant: m.variant || 'info',
      ...(m.title && m.text ? { title: m.title } : {}),
      // toast | sticky | inbox (absent = a toast, or sticky when the server says duration 0)
      ...(m.persistence ? { persistence: m.persistence } : {}),
      ...(m.key ? { key: String(m.key) } : {}),
      ...(actions.length && m.duration ? { duration: m.duration } : {}),
      ...(actions.length ? { actions } : {}),
      // Message.undoable: the toast carries its «Undo» (notify.mjs paints it with oj-message)
      ...(undo ? { undoActionId: undo.actionId, undoLabel: undo.label || m.undoLabel || 'Undo', undoParameters: undo.parameters || {} } : {}),
    })
  }

  // PageBanner(s) an ACTION returned (Vaadin draws them under the page header): they were left in
  // effects.banners and nothing drew them. Each goes to the shell's message band as a toast marked
  // `banner` (notify.mjs bannerNotificationOf), where every chain already sends errors and warnings.
  const BANNER_VARIANTS = { SUCCESS: 'confirmation', WARNING: 'warning', DANGER: 'error' }
  for (const b of increment.banners || [])
    effects.toasts.push({ banner: true, text: b.title || '', description: b.description || '', variant: BANNER_VARIANTS[b.theme] || 'info' })

  // ── fragmentos → shell | superficies ──────────────────────────────────────
  for (const fr of increment.fragments || []) {
    const md = metaOf(fr)

    // The BOOTSTRAP App (root ClientSide type App) configures the chrome. A mediator
    // App does NOT go through here: it arrives wrapped in a ServerSide (child0) and is content.
    if (fr.component?.type === 'ClientSide' && md.type === 'App') {
      // @App(pageWidth): the width of every page that declares none (overviews.mjs pageStyleOf)
      setAppPageWidth(md.pageWidth)
      shell = {
        title: md.title,
        menu: md.menu || [],
        variant: md.variant,
        serverSideType: md.serverSideType, // for the header actions (app-level)
        appContext: md.contextSelectors || [],
        headerActions: md.contextActions || [],
        // the shell's FLOWS (AppShell.actions): a menu RuleLink whose RunAction names one runs
        // its lowered commands client-side (shellFlows.mjs)
        actions: md.actions || [],
        // the app's ACTION catalogue (App.actionCatalogue): an id the shell or the page does not
        // declare runs the catalogue's lowered flow client-side, owner first (shellFlows.mjs)
        actionCatalogue: md.actionCatalogue || [],
        themeToggle: md.themeToggle,
        // @App(density, densityToggle): the app-wide density and the user's "Compact view" switch (density.mjs)
        density: md.density || null,
        densityToggle: md.densityToggle === true,
        // @App(accessKeys): holding Alt shows the access keys (keys.mjs)
        accessKeys: !!md.accessKeys,
        // E2 patterns (appExtras.mjs): app shortcuts / quick launch, live header values, idle warning
        shortcuts: md.shortcuts || [],
        headerValues: md.headerValues || [],
        liveUpdates: !!md.liveUpdates,
        // @App(presence): record pages tell who else has the record open (presence.mjs)
        presence: !!md.presence,
        idleSession: md.idleSession || null,
        // @App(mobileQr): the header's "Open on mobile" action (qr.mjs)
        mobileQr: !!md.mobileQr,
        // AppDto.agentPush: the tab opens its live UI push channel and shows "Connect AI" (agentPush.mjs)
        agentPush: !!md.agentPush,
        // @App(webMcp): the page offers the browser's own agent tools to read and operate it (webMcp.mjs)
        webMcp: !!md.webMcp,
        // The App's NotificationsSupplier → the header bell (notify.mjs)
        notificationsEnabled: !!md.notificationsEnabled,
        // @App(osNotifications): a new inbox entry / a background task ending also through the OS (osNotify.mjs)
        osNotifications: !!md.osNotifications,
        // The App's GlobalSearchSupplier → the Ask palette also searches entities (globalSearch.mjs)
        globalSearchEnabled: !!md.globalSearchEnabled,
        // @App(commandCenter) / @App(chromeless): the Ask palette is the way around (no nav chrome)
        commandCenterEnabled: !!md.commandCenterEnabled || !!md.chromeless,
        chromeless: !!md.chromeless,
        // a data-authored shell's inbox and palette search from REST sources (type: AppShell
        // notifications.source/markRead, globalSearch.source) instead of the app-level actions
        notificationsSource: md.notificationsSource || null,
        notificationsReadSource: md.notificationsReadSource || null,
        globalSearchSource: md.globalSearchSource || null,
        // The App's @Fab: global floating buttons (fabs.mjs)
        fabs: md.fabs || [],
        // the @App logo (@Logo, e.g. /images/hotel-brand.svg — relative to the backend)
        logo: md.logo || '',
        // the app's HOME (@HomeRoute) — the shell boot prefers it over the
        // first menu option
        homeRoute: md.homeRoute || '',
        // AI chat (@AI → App.sseUrl): if present, the shell paints the agent chat button in the header
        sseUrl: md.sseUrl || '',
        // @AI(upload) → the chat's attach button; @AI(mcp) → the mcpUrl the agent uses to operate the app
        uploadUrl: md.uploadUrl || '',
        mcpUrl: md.mcpUrl || '',
        // the shell's "ask" FAB (@App(askLabel, askIcon)): empty = the neutral FAB (Search)
        askLabel: md.askLabel || '',
        askIcon: md.askIcon || '',
        // the HEADER widgets (WidgetSupplier / @Widget): they travel as children of the App with
        // slot "widgets"; projected by headerWidgetsOf (widgets.mjs)
        widgets: (fr.component.children || []).filter((child) => child && child.slot === 'widgets'),
        // AppDto.user: the signed-in user the header's user menu shows (userMenu.mjs), display only
        user: md.user || null,
      }
      continue
    }

    // a Notification an ACTION returned is a TOAST (its title and text), not new content: it used to
    // replace the surface it was aimed at — an Explorer example lost its buttons and showed a band
    if (fr.component?.type === 'ClientSide' && md.type === 'Notification') {
      const text = [md.title, md.text].filter((x) => x != null && String(x).trim()).join(' — ')
      if (text) effects.toasts.push({ text, variant: 'info' })
      continue
    }

    if (fr.action === 'Add') {
      // a returned ConfirmDialog is not a drawer: the chain asks it (returnedConfirmDialogsOf)
      if (md && md.type === 'ConfirmDialog') continue
      const ctx = buildOverlay(fr, opts.initiator)
      // the SAME overlay re-sent while it is open (a Drawer with the same id: the crud's edit
      // drawer after «Save and next», or with its error banner) REFRESHES IN PLACE — it takes the
      // open one's place in the stack instead of stacking a second drawer on top. It gets a new
      // context id on purpose: the chains reset the drawer's draft when the overlay id changes, and
      // the refreshed drawer carries new values (the next row, or what the server kept).
      // …but only a REAL id says "the same overlay": the server stamps the filler `fieldId` on every
      // record without one (a Drawer and the Dialog opened from inside it both carry it), and the
      // overlay's kind must match too — a Dialog is never a refresh of a Drawer. Taking it for one
      // replaced the drawer in the stack, and the drawer was gone once the dialog closed.
      const sameId = fr.component && fr.component.id && fr.component.id !== 'fieldId' ? fr.component.id : null
      const open = sameId ? stack.find((k) => contexts[k] && contexts[k].tree && contexts[k].tree.id === sameId
        && metaOf({ component: contexts[k].tree }).type === md.type) : null
      if (open) {
        // …keeping its unsaved-changes flag: re-sent with an error banner and the values the user
        // typed, they are still unsaved (the web's dirtyGuard.holdThroughReload); a successful
        // «Save and next» clears it with the MarkAsClean that comes with it
        // …and the tab the user had chosen in it
        contexts[ctx.id] = { ...ctx, opener: contexts[open].opener || ctx.opener, dirty: !!contexts[open].dirty, activeTabs: contexts[open].activeTabs }
        refreshed[open] = ctx.id
        delete contexts[open]
        stack[stack.indexOf(open)] = ctx.id
        continue
      }
      contexts[ctx.id] = ctx
      stack.push(ctx.id)
      continue
    }

    // Replace / ReplaceKeepData / State-only: SAME path for form, mediator, island…
    const id = resolveTarget(contexts, fr.targetComponentId)
    const prev = contexts[id] || { id, kind: id === HOST_ID ? 'host' : 'island', state: {}, data: {} }
    const ss = fr.component?.type === 'ServerSide' ? fr.component : null
    // An ACTION answering a bare component (a fluent Form/Page, a Text — what the web paints INSIDE
    // the component that asked) re-renders that surface's content: it keeps its ServerSide envelope
    // (class, actions, triggers — later actions still reach it) with the new tree as its child.
    // Without this the surface's root became a ClientSide node and nothing was projected.
    const intoEnvelope = fr.component && fr.component.type === 'ClientSide' && fr.action !== 'Add'
      && prev.tree && prev.tree.type === 'ServerSide'
    let nextTree = intoEnvelope ? { ...prev.tree, children: [fr.component] } : (fr.component || prev.tree)
    // an overlay that EMBEDS a surface (a Drawer/Dialog whose content is an EmbeddedView: a wizard
    // in a drawer) is painted from `surface`. An answer re-rendering that surface (its next step)
    // replaced the overlay's tree — the Drawer — and left `surface` as it was: the drawer stayed on
    // the step it opened with. The new render goes to the surface and the overlay keeps its frame;
    // a whole new Drawer/Dialog for the same overlay replaces both.
    let nextSurface = prev.surface
    if (fr.component && prev.surface) {
      const type = md && md.type
      if (fr.component.type === 'ClientSide' && (type === 'Drawer' || type === 'Dialog')) {
        nextSurface = md.content && md.content.type === 'ServerSide' ? md.content : null
      } else {
        nextSurface = fr.component.type === 'ServerSide' ? fr.component : { ...prev.surface, children: [fr.component] }
        nextTree = prev.tree
      }
    }
    contexts[id] = {
      ...prev,
      kind: prev.kind,
      ...('surface' in prev ? { surface: nextSurface } : {}),
      tree: nextTree, // no component => State-only: keeps the tree
      pageType: ss?.pageType ?? (fr.component ? undefined : prev.pageType),
      pageWidth: ss?.pageWidth ?? (fr.component ? undefined : prev.pageWidth),
      state: !fr.component
        ? { ...prev.state, ...(fr.state || {}) } // State-only: MERGE (do not erase the island)
        : withInitialValues(fr.component, fr.action === 'ReplaceKeepData'
          ? { ...prev.state, ...(fr.state || md.initialData || {}) }
          : (fr.state ?? md.initialData ?? prev.state)),
      // data = axis of DATA computed by the server (e.g. the listing rows, keyed
      // by component id: {crud: {page: …}}); a data-only fragment MERGES
      data: !fr.component
        ? { ...prev.data, ...(fr.data || {}) }
        : (fr.data ?? {}),
      dirty: false,
    }
    // the screen's window title (@Title, a TitleSupplier) travels as a SetWindowTitle beside the
    // component that loads the screen: the host keeps it, so a COMPOSED page (a Dashboard, a
    // SmartSearchPage…: no Page node to carry a title) is named by it on every repaint, not only
    // on the increment that brought it
    if (id === HOST_ID) {
      // a record (detail/form) replacing a listing — or a crud's MEDIATOR — on the host keeps the
      // listing's width: its header takes it (overviews.mjs recordFrameOf); the record's own editor
      // or view replacing it keeps it too. Anything else drops it.
      const recordType = ss && (ss.pageType === 'detail' || ss.pageType === 'form')
      const listingFrame = !ss ? prev.listingFrame
        : !recordType ? undefined
          : (mediatorOf(prev) || prev.pageType === 'collection') ? { pageType: prev.pageType, pageWidth: prev.pageWidth }
            : prev.listingFrame
      if (listingFrame) contexts[id].listingFrame = listingFrame
      else delete contexts[id].listingFrame
      const own = ss ? hostWindowTitleOf(increment) : null
      if (own != null) contexts[id].windowTitle = own
      else if (ss) delete contexts[id].windowTitle
    }
  }

  // ── commands → effects (some mutate the registry) ─────────────────────────
  // `source`: the surface whose answer emitted it (opts.initiator) — the @SubscribeTo scopes
  // (COMPONENT `from`, SELF) are decided from it (transport busSubscribersOf)
  const source = opts.initiator || null
  const emit = (data) => {
    if (!data) return
    if (typeof data === 'string') effects.events.push({ name: data, detail: null, source })
    // DispatchEventData carries `payload` on the wire; `detail` is the CloseModal's
    else if (data.eventName) effects.events.push({ name: data.eventName, detail: eventDetail(data.payload ?? data.detail ?? null), source })
  }
  for (const c of increment.commands || []) {
    const t = c.targetComponentId
    switch (c.type) {
      case 'SetWindowTitle':
        // as the header shows it: the server's literal escapes around data resolved (`\${` → `${`)
        effects.docTitle = typeof c.data === 'string' ? literalText(c.data) : c.data
        break
      case 'NavigateTo': {
        const d = String(c.data || '')
        effects.navigate = /^https?:/.test(d) ? { url: d } : { route: d }
        break
      }
      case 'PushStateToHistory':
        effects.urlPush = c.data
        break
      case 'CloseModal': {
        const id = t && contexts[t] ? t : stack[stack.length - 1]
        if (id) {
          delete contexts[id]
          const i = stack.indexOf(id)
          if (i >= 0) stack.splice(i, 1)
        }
        emit(c.data) // the close's eventName → bus (e.g. refresh of the crud's listing)
        break
      }
      case 'DispatchEvent': {
        // what an overlay component returns to whoever opened it (the selector of a
        // @Searchable: the chosen value, its label, and closing itself)
        if (applyOverlayEvent(contexts, stack, c.data)) break
        // a navigation-requested the server sends (a task page's «Back to list») is a navigation,
        // as the web renderer's shell takes it (updateRoute) — not a bus event nobody subscribes to
        const navigation = navigationRequestedOf(c.data)
        if (navigation) {
          effects.navigate = { route: navigation.route }
          break
        }
        emit(c.data)
        break
      }
      case 'MarkAsClean': {
        const id = markTargetOf(contexts, t, refreshed, opts)
        // `cleaned` counts the MarkAsCleans: a second one on an already clean context is still news
        // to whoever keeps its own flag (the page's mateuDirty — shellFlows.pageDirtyAfterAction)
        if (id && contexts[id]) contexts[id] = { ...contexts[id], dirty: false, cleaned: (contexts[id].cleaned || 0) + 1 }
        break
      }
      case 'MarkAsDirty': {
        const id = markTargetOf(contexts, t, refreshed, opts)
        if (id && contexts[id]) contexts[id] = { ...contexts[id], dirty: true }
        break
      }
      case 'DownloadFile':
        effects.download = c.data
        effects.downloads.push(c.data)
        break
      case 'Print':
        effects.print = true
        break
      case 'RunAction':
        effects.runActions.push(c.data)
        break
      case 'UpdateHeaderValue': {
        // a live header value (the business date…): this tab, and the others through storage
        const d = c.data && typeof c.data === 'object' ? c.data : {}
        if (d.id) effects.headerValues.push({ id: String(d.id), value: d.value == null ? '' : String(d.value) })
        break
      }
      case 'Focus':
        // the field or component the server sends the user to (UICommand.focus)
        if (typeof c.data === 'string' && c.data) effects.focus = c.data
        break
      case 'Announce': {
        // the Redwood `announcement` slot: polite by default, assertive when the server says so
        const d = c.data && typeof c.data === 'object' ? c.data : { text: c.data }
        const text = d.text == null ? '' : String(d.text).trim()
        if (text) effects.announcements.push({ text, assertive: !!d.assertive })
        break
      }
    }
  }

  // the app levels (P1) belong to the SCREEN, not to an increment: an action on the tab
  // (the listing's OnLoad search) does not erase them
  const kept = {}
  if (reg.appLevels) kept.appLevels = reg.appLevels
  if (reg.loadedRoute) kept.loadedRoute = reg.loadedRoute
  // the APP's state and data (UIIncrementDto.appState / appData: an action returning AppState /
  // AppData): app-wide, merged answer after answer — what `${appState.x}` / `${appData.x}` read
  const appState = mergedAppScope(reg.appState, increment.appState)
  const appData = mergedAppScope(reg.appData, increment.appData)
  if (appState) kept.appState = appState
  if (appData) kept.appData = appData
  // the projections that follow read them (content.mjs islandContentOf)
  setAppScope(kept)
  return { ...kept, contexts, stack, shell, effects }
}

/** An event's payload, the parameters of what it runs: an object as it is, one value as `value` (the web's rule). */
const eventDetail = (payload) => (payload == null || (typeof payload === 'object' && !Array.isArray(payload)) ? payload : { value: payload })

/** The detail of a DispatchEvent asking the shell to navigate (`navigation-requested`, its fields in
 *  `payload` — or `detail` — with a route), or null for any other event. */
export function navigationRequestedOf(data) {
  if (!data || typeof data !== 'object' || data.eventName !== 'navigation-requested') return null
  const detail = data.payload ?? data.detail
  return detail && typeof detail === 'object' && typeof detail.route === 'string' && detail.route ? detail : null
}

/** The SetWindowTitle an increment addresses to the screen (not the shell's: the App's own title
 *  travels with target `shell`), as text; null when there is none. */
function hostWindowTitleOf(increment) {
  for (const c of (increment && increment.commands) || []) {
    if (c && c.type === 'SetWindowTitle' && typeof c.data === 'string' && c.targetComponentId !== 'shell') {
      const t = literalText(c.data).trim()
      if (t) return t
    }
  }
  return null
}
