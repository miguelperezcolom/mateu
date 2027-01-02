// Bridge transport — contract CONFIRMED against demo/demo-vb (see DESIGN-NOTES
// "Transport"): shell bootstrap through sync/_no_route with actionId '__load__'; everything else
// through sync/{route|_no_route} with actionId '' on loads. SINGLE source: this file is
// tested in Node (capture.mjs) and packaged as AMD for VB (make-amd.mjs).

import { forgetServerRefusals } from './a11y.mjs'
import { actionFailed, actionSucceeded } from './polling.mjs'
import { answerOutcomeOf } from './actionOutcome.mjs'
import { heldAppState, reduceContexts, mediatorOf, HOST_ID, formLookupsOf, markLookupsLoaded, actionTransportOf, splitNestedApps, onLoadTriggers, listingOf, pendingSubresourcesOf, withSubresources, withInitialValues, inlineIslandOf, withoutWindowCommands, returnedConfirmDialogsOf, findByType, pageListingNodeOf } from './reduceContexts.mjs'
import { fetchWithPolicy, classifyRequestFailure, connectivity, pendingActions, isIdempotentAction, currentView, isViewStale, staleResponseError, isStaleResponse, duplicateAnswer, duplicateStream } from './resilience.mjs'
import { awaitBundle, hasBundle, bundledIncrementFor } from './bundle.mjs'
import { staticRemoteLoad } from './staticRemotes.mjs'
import { asSection, labelledByShell, markHidden, unavailableMount, localMenuOptionOf, routeCollisionsOf, routeCollisionMessage, mountPrefix } from './navTree.mjs'
import { currentMount, pathOfRoute, underPublicBase } from './mount.mjs'
import { restAnswerOf, loadRestOptions, adoptAppSources, adoptReferencedSources } from './restSources.mjs'
import { observeWireVersion } from './wireVersion.mjs'
import { chromeText } from './i18n.mjs'
import { noteDocumentBase, noteRegistry } from './files.mjs'
import { trustShellBase, trustDeclaredRemoteBases, isTrustedOrigin } from './hostHeaders.mjs'
import { neutralizeUntrusted } from './untrusted.mjs'
import { noteProgress, progressCommandsOf, withoutProgressCommands, isEmptyIncrement, setTaskTransport, recoverUnfinishedTasks } from './tasks.mjs'
import { noteDetachedMessages } from './inbox.mjs'
import { withSurfaceSelection, clearNestedSelection } from './core/listing.mjs'
import { pageFlowOf, isEmbeddedMediator } from './shellFlows.mjs'
import { actionOriginOf } from './actionOrigin.mjs'
import { viaOffline, afterFirstContent, offlineCallOf, setOfflinePorts, setOfflineModuleLoader } from './offline.mjs'
import { offlineIdentityOf } from './offlineIdentity.mjs'
import { STEP_UP_HEADER, STEP_UP_VERIFY_ACTION, confirmStepUp, stepUpAsker, stepUpChallengeOf, stepUpVerdictOf, unconfirmedStepUpAnswer, unconfirmedStepUpOf } from './stepUp.mjs'

/** Where a load that draws nothing sends the person, else null (a browser path or a route). */
export function redirectOfLoad(increment) {
  if (((increment && increment.fragments) || []).some((f) => f && f.component)) return null
  const data = ((increment && increment.commands) || []).find((c) => c && c.type === 'NavigateTo')?.data
  return typeof data === 'string' && data && !/^https?:/.test(data) ? data : null
}

/** An absolute base url on another origin than the page's (false outside a browser). */
export function isForeignBase(base) {
  if (!base || !/^https?:\/\//i.test(String(base))) return false
  try {
    return typeof location !== 'undefined' && !!location.origin && new URL(String(base)).origin !== location.origin
  } catch {
    return false
  }
}

/** POST {base}/mateu/v3/sync/{route} — the standard request (= AxiosMateuApiClient.runAction).
 *  It goes out TIED to the current screen (resilience.currentView): if another one is showing by
 *  the time it answers, the response is dropped silently. Background ones (quiet/isolated: widgets,
 *  remote menus) belong to no screen; `options.view` sets it by hand (null: none). */
/** The request's `origin` member (actionOrigin.mjs): the caller's, else what the last input says. */
function withOrigin(extra) {
  const origin = actionOriginOf(extra && extra.origin, extra && extra.parameters)
  return origin ? { origin } : {}
}

export async function callMateu(base, body, options = {}) {
  // a root-relative base the server named (a sibling mount) under the app's public base (mount.mjs)
  base = underPublicBase(base)
  // A backend of ANOTHER origin (a micro frontend's server, a federated pod) that does not answer
  // says nothing about the user's connection: its request is isolated from the connectivity tracker,
  // as the web client does (AxiosMateuApiClient, isForeignBaseUrl). A down island used to raise the
  // page-wide "no connection" band, and "connection restored" right after.
  if (!options.isolated && isForeignBase(base)) options = { ...options, isolated: true }
  const view = options.view !== undefined ? options.view
    : (options.quiet || options.isolated) ? null : currentView()
  // a static remote (its base names a bundle's manifest) has no server to POST to: its LOADS are
  // answered from the manifest (staticRemotes.mjs — pre-rendered, or a specsOnly definition expanded
  // here), anything else has nowhere to go
  if (isStaticBundleBase(base)) {
    if (body.actionId) throw staticRemoteError(base)
    const view = options.view !== undefined ? options.view : (options.quiet || options.isolated) ? null : currentView()
    const route = routeForRemote(base, body.route || '').split('?')[0]
    const bundled = await staticRemoteLoad(base, route, body.consumedRoute, body.initiatorComponentId || '')
    if (!bundled) throw staticRemoteError(base, route)
    if (isViewStale(view)) throw staleResponseError(body.actionId)
    const increment = answeredBy(base, bundled)
    adoptReferencedSources(increment)
    return increment
  }
  const bare = routeForRemote(base, body.route || '').replace(/^\//, '')
  noteDocumentBase(base) // a parked Document is requested from THIS backend
  const query = typeof options.urlQuery === 'string' && options.urlQuery[0] === '?' ? options.urlQuery : ''
  // `covered`: the app's offline copy answers it when the server cannot be reached (offline.mjs)
  const send = async (covered) => {
    const res = await postSync(base, bare, query, body, options.stepUpProof ? { [STEP_UP_HEADER]: options.stepUpProof } : {},
      { ...options, view, offlineCovered: covered })
    // R1: an origin the shell does not trust (an agent-named base, a remote's own remote) answers
    // through the untrusted strip: what it sends cannot run code in this tab
    return answeredBy(base, await res.json())
  }
  // offline operation (offline.mjs): an app that works offline is answered from this browser's copy
  // when the server cannot be reached; another origin's island never is
  const increment = options.isolated ? await send(false)
    : await viaOffline(base, offlineCallOf({ ...body, route: bare ? `/${bare}` : '' }), send, isUnreachableFailure)
  observeWireVersion(increment)
  if (answerObserver) { try { answerObserver(increment) } catch (e) { /* an observer cannot break a call */ } }
  // the catalogue entries this response names by ref (a page with no app shell gets them no other way)
  adoptReferencedSources(increment)
  // the body takes time too: whatever arrives after the screen changed is not applied either
  if (isViewStale(view)) throw staleResponseError(body.actionId)
  // a @StepUp action the server held: the user confirms who they are and the SAME request is
  // repeated with the proof the server issued (stepUp.mjs)
  const challenge = stepUpChallengeOf(increment)
  const ask = stepUpAsker()
  if (!challenge || !ask || options.stepUpProof) return increment
  // no proof means two things: the user closed the question, or no attempt was accepted
  let cancelled = false
  const asking = async (asked, error) => {
    const typed = await ask(asked, error)
    if (typed == null) cancelled = true
    return typed
  }
  const proof = await confirmStepUp(challenge, asking, async (response) => stepUpVerdictOf(await callMateu(base, {
    ...body, actionId: STEP_UP_VERIFY_ACTION, parameters: { challenge: challenge.challenge, response },
  }, { ...options, quiet: true })), chromeText('stepUpFailed'))
  if (!proof) return unconfirmedStepUpAnswer(increment, cancelled ? 'cancelled' : 'failed')
  return callMateu(base, body, { ...options, stepUpProof: proof })
}

/** POST {base}/mateu/v3/sync/{bare}: the body as the server reads it, with these extra headers. */
function postSync(base, bare, query, body, headers, options) {
  return fetchWithPolicy(`${base}/mateu/v3/sync/${bare || '_no_route'}${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      appState: {},
      componentState: {},
      parameters: {},
      initiatorComponentId: '',
      consumedRoute: '',
      serverSideType: undefined,
      ...body,
      route: bare ? `/${bare}` : '',
    }),
  }, { actionId: body.actionId, timeoutMillis: options.timeoutMillis, idempotent: options.idempotent, quiet: options.quiet, isolated: options.isolated, local: options.local, view: options.view, readsJson: true, offlineCovered: !!options.offlineCovered, stillTheirs: options.stillTheirs })
}

/** A failure that means "the server cannot be reached" (the offline copy answers it instead). */
export function isUnreachableFailure(error) {
  const kind = error && error.failure && error.failure.kind
  return kind === 'offline' || kind === 'timeout'
}

/**
 * The ports the offline machinery of `base` is started with (libs/mateu redwoodOffline.ts): its
 * Mateu calls straight to the server — quiet, tied to no screen, never through the offline copy (a
 * queued action answered by the copy would count as sent) —, the bridge's classifier and
 * connectivity; the notices, the language and the router come from the shell (`shell`).
 */
export function offlinePortsFor(base, shell) {
  return {
    async call(body, headers, stillTheirs) {
      const bare = routeForRemote(base, body.route || '').replace(/^\//, '')
      const res = await postSync(underPublicBase(base), bare, '', body, headers || {}, { quiet: true, view: null, stillTheirs })
      return answeredBy(base, await res.json())
    },
    // asked at every use: the module keeps no token and no answer of its own
    identity: () => offlineIdentityOf(underPublicBase(base)),
    classify: (error) => (error && error.failure) || classifyRequestFailure(error, { online: connectivity.isOnline() }),
    connectivity: { isOnline: () => connectivity.isOnline(), subscribe: (l) => connectivity.subscribe(l) },
    locale: () => (shell && shell.locale ? shell.locale() : undefined),
    notify: (text, tone, stays) => {
      if (!shell || !shell.notify) return
      if (stays) afterFirstContent(() => shell.notify(text, tone, true))
      else shell.notify(text, tone)
    },
    openRoute: (route) => { if (shell && shell.openRoute) shell.openRoute(route) },
  }
}

/** Offline operation on this page: the machinery's loader and the shell's ports (loadMateuShell). */
export function enableOffline(loader, shell) {
  setOfflineModuleLoader(loader)
  setOfflinePorts((base) => offlinePortsFor(base, shell))
}

/**
 * An app header action (AppActionsSupplier), dispatched app-level. A write goes once however often
 * it is pressed while it is in flight (N-14, GA review 2): the same double-submit slot as a content
 * action (runMateuAction); a second press answers duplicateAnswer() and the chain stops there.
 */
export async function callAppHeaderAction(base, body, options = {}) {
  const exclusive = !isIdempotentAction(body && body.actionId, options.idempotent)
  const key = pendingActions.key('__app-header__', body && body.actionId)
  if (exclusive && !pendingActions.begin(key)) return duplicateAnswer()
  try {
    return await callMateu(base, body, options)
  } finally {
    if (exclusive) pendingActions.end(key)
  }
}

// Who hears every answer callMateu gets (the live UI push summary keeps the last messages,
// agentPush.mjs): one observer, set once.
let answerObserver = null

/** Sets the observer of every answer callMateu gets (null = none). */
export function setAnswerObserver(fn) { answerObserver = typeof fn === 'function' ? fn : null }

/** An answer as it may be painted: as written from a trusted origin (hostHeaders.isTrustedOrigin),
 *  through the untrusted strip (untrusted.mjs) from any other. */
export function answeredBy(base, increment) {
  return isTrustedOrigin(`${base}/mateu/v3/`) ? increment : neutralizeUntrusted(increment)
}

/** Shell bootstrap: the root App, a `__load__` of the mount root (sync/_no_route).
 *  Static-bundle: the shell is NOT exported (the bundle stores route loads, not the App's __load__),
 *  so in hybrid mode (bundle + backend) the menu comes from the backend as always; but if the
 *  backend is NOT there (pure static deployment) and the bundle carries the root route, it falls
 *  back to it so the app boots anyway. Only on failure — the happy path does not change. */
/** The shell's first load. `appState`: the app state it is sent with — the embedded <mateu-ui>'s
 *  app-context (the backend may build the App, its menu, per company / hotel); none by default. */
export async function bootstrapShell(base, initiator = 'shell', appState = null) {
  // the shell's own backend is trusted with the user's token (hostHeaders.storedTokenMayGoTo)
  trustShellBase(base)
  await awaitBundle()
  // with a bundle that can boot the shell by itself, the backend is only PROBED: on a static host
  // its absence is the normal case, not an error band nor a sign of being offline
  const fallback = hasBundle() ? bundledIncrementFor('', initiator) : undefined
  try {
    const send = async (covered) => {
      const res = await fetchWithPolicy(`${base}/mateu/v3/sync/_no_route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route: '', actionId: '__load__', componentState: {}, initiatorComponentId: initiator,
          ...(appState && typeof appState === 'object' && Object.keys(appState).length ? { appState } : {}),
        }),
      }, fallback ? { actionId: '__load__', quiet: true, isolated: true, readsJson: true } : { actionId: '__load__', readsJson: true, offlineCovered: covered })
      return res.json()
    }
    // the shell's load is where an app says it works offline (AppDto.offline): through the offline
    // copy (offline.mjs) as the web's shell load — the copy keeps it, and answers it with no server
    const increment = fallback ? await send(false)
      : await viaOffline(base, offlineCallOf({ route: '', consumedRoute: '_empty', actionId: '', initiatorComponentId: initiator }), send, isUnreachableFailure)
    observeWireVersion(increment)
    adoptReferencedSources(increment)
    // the App carries the REST source catalogue (restSources) and the sample-mode opt-in
    return adoptAppSources(increment)
  } catch (e) {
    if (fallback) return fallback
    throw e
  }
}

/** INTERNAL route of a mediator/island after a state._route flip: outbound base +
 *  flip + query markers (the ?_embeddedMediator=1&_inline=1 must keep travelling). */
export function composeInnerRoute(outboundRoute, flip) {
  if (!flip || flip === '/' ) return outboundRoute
  const queryIndex = outboundRoute.indexOf('?')
  const base = queryIndex >= 0 ? outboundRoute.slice(0, queryIndex) : outboundRoute
  const query = queryIndex >= 0 ? outboundRoute.slice(queryIndex) : ''
  return base + flip + query
}

/**
 * The base of a PAGE crud to which its internal routes are appended (`/QN29HB`, `/QN29HB/edit`,
 * `/new`): its `consumedRoute`, not the route it was loaded with. Coming from the listing both
 * match (`/booking/bookings`), but a detail opened by direct link is loaded with
 * `/booking/bookings/QN29HB` and what is consumed is `/booking/bookings`: appending the Edit's
 * `/QN29HB/edit` there gave `/booking/bookings/QN29HB/QN29HB/edit`. Only when what is consumed is
 * a prefix of the route; an embedded mediator (no consumedRoute) keeps its route and its query markers.
 */
export function mediatorBaseOf(outbound, fallbackRoute = '') {
  const o = outbound || {}
  const own = o.route && o.route !== 'null' && o.route !== 'undefined' ? o.route : ''
  const loaded = own || (fallbackRoute && fallbackRoute !== 'null' ? fallbackRoute : '')
  // the ROOT of the mount is "" (a crud at @UI("")): "/" + "/P-002" composed "//P-002"
  const route = loaded === '/' ? '' : loaded
  const consumed = o.consumedRoute
  if (o.mountRoot) {
    const q = route.indexOf('?')
    return q >= 0 ? route.slice(q) : ''
  }
  if (!consumed || consumed === '_empty' || !consumed.startsWith('/')) return route
  const queryIndex = route.indexOf('?')
  const path = queryIndex >= 0 ? route.slice(0, queryIndex) : route
  const query = queryIndex >= 0 ? route.slice(queryIndex) : ''
  if (path !== consumed && path.startsWith(consumed + '/')) return consumed + query
  return route
}

/**
 * Does the response to an action ask to reload the mediator's internal route? Returns that route,
 * or null if there is no flip.
 *
 * A PAGE crud does not answer with the detail: it answers a STATE-ONLY fragment whose `_route`
 * points at it (row click → `/2CSXZN`, New → `/new`), meaning "reload my internal route
 * with this state". Whoever does not follow the flip is left looking at the listing: the request
 * goes out, the server answers 200, and nothing happens — the hardest failure of all to spot.
 *
 * The criterion is SEMANTIC (compare the `_route` value before and after), not by identity:
 * VB objects are proxies and references say nothing.
 */
export function routeFlipOf(previousState, nextCtx, increment, fallbackRoute = '') {
  const stateOnly = increment && (increment.fragments || []).length > 0
    && (increment.fragments || []).every((f) => !f.component)
  if (!stateOnly || !nextCtx || !nextCtx.state) return null
  const flip = nextCtx.state._route
  const previous = previousState ? previousState._route : undefined
  if (flip == null || flip === previous) return null
  const outbound = nextCtx.outbound || {}
  // a page whose `_route` is the WHOLE route (a MasterDetailView: /order → /order/__md/items) answers it
  // whole again: put after the base it was /order/order/__md/items, one level more with every pick
  const base = mediatorBaseOf(outbound, fallbackRoute)
  const root = base.split('?')[0]
  const within = (r) => root.length > 1 && root.startsWith('/') && (r === root || String(r || '').startsWith(root + '/'))
  if (within(previous) && within(flip)) return flip
  return composeInnerRoute(base, flip)
}

// ── a mount whose @UI is not an App ───────────────────────────────────────────────────────────
// @UI("/hello") on a plain page, @UI("/products") on a crud: the bootstrap (sync/_no_route, __load__)
// answers the page itself or nothing at all ("__load__ not supported by ProductsCrud") — never an
// App with a menu —, so there is no shell and no home route. Its home is the mount's own UI, which
// the sync endpoint resolves for a FRESH load: route '' with consumedRoute '_empty', exactly what
// the web renderer sends on a deep link or a reload. The shell remembers that the mount has no App
// and the home load ('' or '/') goes out that way.
let mountWithoutApp = false

/** What a mediator's content load consumes: its root route, else the route it was loaded with —
 *  where the root of the mount is "" (what the web client sends), never "/": a crud mounted at
 *  @UI("") read "/" as a record id and answered its own home with "Not found". */
export function mediatorConsumedRoute(info, effectiveRoute) {
  if (info && (info.rootRoute || info.rootKnown)) return info.rootRoute
  return !effectiveRoute || effectiveRoute === '/' ? '' : effectiveRoute
}

/** Did the bootstrap answer an App (the root of a console with its menu)? */
export function bootstrapHasApp(increment) {
  const fragments = (increment && increment.fragments) || []
  // a MEDIATOR-variant App is the chromeless wrapper of a crud mounted as the @UI — not a console
  // with a menu: the mount has no shell, exactly as when the bootstrap answered a page
  const isShellApp = (metadata) => !!metadata && metadata.type === 'App' && metadata.variant !== 'MEDIATOR'
  return fragments.some((f) => {
    const c = f && f.component
    if (!c) return false
    if (isShellApp(c.metadata)) return true
    return (c.children || []).some((child) => child && isShellApp(child.metadata))
  })
}

export function setMountWithoutApp(value) { mountWithoutApp = !!value }

/** Load of a route (actionId '': the real __load__; extra = consumedRoute/serverSideType…).
 *  Static-bundle: if a manifest is loaded, the load is answered FROM the bundle (no backend);
 *  it waits for the in-flight manifest fetch (the first load may get ahead of it) and, if the route
 *  is not in the bundle, falls back to the backend — so a hybrid deployment (bundle + backend) keeps working. */
/** loadRoute with the screen's query on the request URL (and in the bundle's lookup). */
function loadRouteWithQuery(base, route, initiator, extra, urlQuery) {
  if (!urlQuery || urlQuery === '?') return loadRoute(base, route, initiator, extra)
  return loadRoute(base, route + urlQuery, initiator, extra, { urlQuery })
}

export const loadRoute = async (base, route, initiator = '', extra = {}, callOptions = {}) => {
  // the home of a mount whose @UI is not an App: a fresh load of the mount — see bootstrapHasApp
  if ((!route || route === '/') && mountWithoutApp && !extra.consumedRoute && extra.serverSideType == null) {
    extra = { ...extra, consumedRoute: '_empty' }
  } else if (mountWithoutApp && route && route !== '/') {
    // …and below the mount (a deep link to /products/new): with no App to resolve it relative to,
    // the server knows the crud's inner routes by their full path, mount included
    route = pathOfRoute(route, currentMount())
    // a crud mounted at the ROOT (@UI("")) has no path prefix the server could match /P-001 by:
    // the deep link goes out as a FRESH load of the mount, as the web client sends it — the
    // answer is the crud's mediator, whose home is the record (followed in loadRouteInto)
    if (!currentMount() && !extra.consumedRoute && extra.serverSideType == null) {
      extra = { ...extra, consumedRoute: '_empty' }
    }
  }
  await awaitBundle()
  if (hasBundle()) {
    // a load INTO the shell (any but the fresh '_empty' one) gets the route's content, never the
    // shell aimed at it
    const bundled = bundledIncrementFor(route, initiator, { content: extra.consumedRoute !== '_empty' })
    if (bundled) return bundled
  }
  // the query rides the URL (callOptions.urlQuery), never the body's route
  const at = callOptions.urlQuery ? String(route).indexOf('?') : -1
  return callMateu(base, { route: at >= 0 ? String(route).slice(0, at) : route, actionId: '', initiatorComponentId: initiator, ...extra }, callOptions)
}

/**
 * The appState an ACTION sends: the app state the answers left (heldAppState — what an action
 * returning AppState or a route's `appState:` seed put there, the host's and every island's), under
 * the caller's (the @AppContext picks: a pick the user just made beats the value an older answer
 * echoed), under what the context itself was given (a MicroFrontend's declared `appState`, kept
 * in its outbound by loadSubresource). Before, only the @AppContext picks travelled: an island's —
 * and the page's — answered appState was shown (`${appState.x}`) but never sent back, and a
 * MicroFrontend's declared appState reached its first load only.
 */
export function requestAppStateOf(outbound, sent) {
  const own = outbound && outbound.appState && typeof outbound.appState === 'object' ? outbound.appState : {}
  return { ...heldAppState(), ...(sent || {}), ...own }
}

/** Outgoing action: builds the request from the CONTEXT — "send the state you already have".
 *  The 4 route fields come from the `outbound` that loadRouteInto stamped when loading the
 *  context (a mediator needs consumedRoute + serverSideType on actions too). */
export function runMateuAction(base, ctx, route, actionId, componentState, extra = {}) {
  // Double-submit guard — BEFORE the REST branch too: a REST action is how a definition-only page
  // or a static bundle WRITES, and a double click sent two POSTs (R-6). A read is EXEMPT from
  // exclusivity: the guard exists because a second POST of a write means a second row, whereas a
  // second read only means fresher data — and blocking them would break type-ahead, where the
  // search for "mad" would be dropped because the one for "ma" is in flight. The slot is per
  // parameter set (pendingActions.key): edits of two rows are two writes (R-4).
  const initiator = (ctx && ctx.tree && ctx.tree.id) || (ctx && ctx.id) || ''
  const exclusive = !isIdempotentAction(actionId, extra && extra.idempotent) && actionId !== '__restdata__'
  const key = pendingActions.key(initiator, actionId, extra && extra.parameters)
  // sent again: what the server refused the last time goes (a11y.mjs)
  if (exclusive) forgetServerRefusals()
  if (exclusive && !pendingActions.begin(key)) {
    // Duplicate: dropped BEFORE building the request; answered with an increment that changes nothing
    return Promise.resolve(duplicateAnswer())
  }
  const release = () => { if (exclusive) pendingActions.end(key) }
  // A REST-backed action never reaches the Mateu server as itself: the `search` of a listing with a
  // rowsSource, and any action declaring a restAction (the route's `__restdata__` load included),
  // are answered here — direct with fetch, or proxied through the reserved `__restfetch__` action
  // (restSources.mjs). The increment is shaped like the server's, so the chains do not know.
  let restAnswer
  try {
    restAnswer = restAnswerOf(ctx, actionId, componentState, {
      route,
      appState: (extra && extra.appState) || {},
      parameters: (extra && extra.parameters) || {},
      server: (parameters, idempotent) => runMateuAction(base, ctx, route, '__restfetch__', componentState,
        { ...extra, parameters, idempotent: !!idempotent }),
    })
  } catch (e) {
    release()
    throw e
  }
  if (restAnswer) return Promise.resolve(restAnswer).then((inc) => { release(); return inc }, (e) => { release(); throw e })
  // the OnSuccess ones (periodic refresh) are read from the context that LAUNCHES the action
  const source = ctx
  // the action goes to the ServerSide that DECLARES it (the view, not the mediator that loaded it): also
  // the triggers — the «refresh» OnLoad of a view loaded by a crud —, not only the buttons
  ctx = actionTransportOf(ctx, actionId)
  const outbound = (ctx && ctx.outbound) || {}
  // A surface loaded from another pod keeps talking to THAT pod. The base travels in the
  // outbound for the same reason as the 4 route fields: whoever fires an action (a listing's
  // `search` trigger, a toolbar button) knows which context it comes from, but
  // not which backend it came from — and sending it to the shell answers it empty, with no error.
  base = outbound.baseUrl != null ? outbound.baseUrl : base
  // a proxied REST WRITE rides `__restfetch__`, which reads as a component's own (local) request:
  // it is the user's press, so it shows the busy state like any action (R-6)
  const proxiedWrite = actionId === '__restfetch__' && !!(extra && extra.parameters && extra.parameters._sourceKind === 'action')
  return callMateu(base, {
    route: outbound.route || route,
    consumedRoute: outbound.consumedRoute || '',
    actionId,
    componentState: componentState || (ctx && ctx.state) || {},
    serverSideType: outbound.serverSideType || (ctx && ctx.tree && ctx.tree.serverSideType),
    initiatorComponentId: initiator,
    // an EMBEDDED MicroFrontend (chrome) says so on every request: its server sends no window commands
    ...(outbound.embeddedChrome ? { embeddedChrome: outbound.embeddedChrome } : {}),
    ...extra,
    ...withOrigin(extra),
    appState: requestAppStateOf(outbound, extra && extra.appState),
  }, { timeoutMillis: extra && extra.timeoutMillis, idempotent: extra && extra.idempotent, ...(proxiedWrite ? { local: false } : {}) })
    .then((inc) => {
      release()
      // an action the user did not confirm did not run: nothing follows a "no", and when every attempt
      // was refused it failed (its OnError follows)
      const outcome = inc ? answerOutcomeOf(inc) : 'cancelled'
      if (outcome === 'ok') actionSucceeded(source, actionId)
      if (outcome === 'error') actionFailed(source, actionId)
      if (unconfirmedStepUpOf(inc)) return inc // as marked: a REST action (and a flow) reads the mark
      // …and whatever an older remote still sends, the window is not the island's to name
      return outbound.embeddedChrome || outbound.windowless ? withoutWindowCommands(inc) : inc
    }, (e) => { release(); throw e })
}

/**
 * Loads the options of a context's REMOTE lookups that do not have them yet (the editable
 * fields of its form and the filters of its listing; formLookupsOf): one empty search
 * per lookup (`search-<field>`, up to 200), in parallel, against the ServerSide that declares it
 * — or the mediator, which resolves it with its filters class —, with the context's state.
 * Each response leaves its options in ctx.data[field]; the failing ones are marked as loaded too,
 * so they are not repeated on every action. Returns the new registry.
 */
export async function loadLookups(base, reg, ctxId = HOST_ID, opts = {}) {
  // the options of the fields backed by a REST source (optionsSource) — direct, or proxied
  reg = await loadRestOptions(reg, ctxId, {
    draft: opts.draft,
    appState: opts.appState || {},
    server: (parameters, idempotent) => {
      const owner = reg.contexts[ctxId]
      return runMateuAction(base, owner, opts.route || '', '__restfetch__', { ...(owner.state || {}), ...(opts.draft || {}) },
        { parameters, appState: opts.appState || {}, idempotent: !!idempotent })
    },
  })
  const ctx = reg && reg.contexts && reg.contexts[ctxId]
  const pending = formLookupsOf(ctx)
  if (!pending.length) return reg
  const state = { ...(ctx.state || {}), ...(opts.draft || {}) }
  const found = await Promise.all(pending.map((lookup) =>
    runMateuAction(base, actionTransportOf(ctx, lookup.actionId), opts.route || '', lookup.actionId, state, {
      parameters: { searchText: '', fieldId: lookup.fieldId, size: 200, page: 0 },
      appState: opts.appState || {},
      idempotent: true,
    }).catch(() => null)))
  let out = reg
  for (const inc of found) {
    // only the DATA: a failing lookup must not paint its error over the screen
    if (inc) out = reduceContexts(out, { fragments: (inc.fragments || []).filter((f) => !f.component) })
  }
  return markLookupsLoaded(out, ctxId, pending.map((lookup) => lookup.fieldId))
}

/** SSE action (Action.sse(true), e.g. LongTask): POST {base}/mateu/v3/sse/{route} with
 *  Accept text/event-stream — the response is a STREAM of UIIncrements (data: …\n\n).
 *  Every `Progress` command goes to the TASK CENTER (tasks.mjs) as it arrives and is taken out of
 *  the increment (one left with nothing else is not delivered). The rest is DELIVERED LIVE via
 *  `extra.onIncrement(inc)` (async); if the callback returns true, the increment is considered
 *  CONSUMED and excluded from the returned list. Without a callback, classic behaviour: full list
 *  at the end.
 *  A task outlives its screen: once the stream has reported a task, a navigation does not cut it —
 *  its progress keeps reaching the center, what it would paint on the old screen is dropped (an
 *  `inbox` message lands in the session's inbox), and the call ends as a stale response. */
export async function runMateuActionSse(base, ctx, route, actionId, componentState, extra = {}) {
  const { onIncrement, view: ownView, recover = true, ...bodyExtra } = extra || {}
  // tied to the current screen, like callMateu (each increment is checked as it arrives) — unless
  // the caller says otherwise: `view: null` belongs to no screen (a reattached task's resume)
  const view = extra && 'view' in extra ? ownView : currentView()
  // the double-submit guard of the sync path, for a stream too: a double click on a LongTask
  // button started two tasks (R-4). A resume that belongs to no screen (`view: null`) is not a press.
  const initiatorId = (ctx && ctx.tree && ctx.tree.id) || (ctx && ctx.id) || (bodyExtra && bodyExtra.initiatorComponentId) || ''
  const exclusive = view !== null && !isIdempotentAction(actionId, bodyExtra && bodyExtra.idempotent)
  const key = pendingActions.key(initiatorId, actionId, bodyExtra && bodyExtra.parameters)
  if (exclusive && !pendingActions.begin(key)) return duplicateStream()
  if (exclusive) forgetServerRefusals()
  try {
    return await streamMateuAction(base, ctx, route, actionId, componentState, { onIncrement, view, recover, bodyExtra })
  } finally {
    if (exclusive) pendingActions.end(key)
  }
}

async function streamMateuAction(base, ctx, route, actionId, componentState, { onIncrement, view, recover, bodyExtra }) {
  ctx = actionTransportOf(ctx, actionId)
  const outbound = (ctx && ctx.outbound) || {}
  base = outbound.baseUrl != null ? outbound.baseUrl : base
  const effectiveRoute = outbound.route || route || ''
  const bare = routeForRemote(base, effectiveRoute).replace(/^\//, '')
  noteDocumentBase(base)
  // No timeout: a LongTask keeps the stream open by design, so a ceiling would
  // kill it halfway. It still goes through the policy so the failure arrives classified.
  const res = await fetchWithPolicy(`${base}/mateu/v3/sse/${bare || '_no_route'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({
      appState: {},
      componentState: componentState || (ctx && ctx.state) || {},
      parameters: {},
      initiatorComponentId: (ctx && ctx.tree && ctx.tree.id) || (ctx && ctx.id) || '',
      consumedRoute: outbound.consumedRoute || '',
      serverSideType: outbound.serverSideType || (ctx && ctx.tree && ctx.tree.serverSideType),
      ...(outbound.embeddedChrome ? { embeddedChrome: outbound.embeddedChrome } : {}),
      ...bodyExtra,
      ...withOrigin(bodyExtra),
      appState: requestAppStateOf(outbound, bodyExtra.appState),
      route: bare ? `/${bare}` : '',
      actionId,
    }),
  }, { actionId, timeoutMillis: -1, view, readsPastStale: true })
  // who started the task(s) this stream reports: Cancel, Retry and result actions go back there
  const origin = {
    base, route: bare ? `/${bare}` : '', actionId, view,
    parameters: bodyExtra.parameters || {},
    // the @AppContext values travel with a Retry too
    appState: bodyExtra.appState || {},
    componentState: componentState || (ctx && ctx.state) || {},
    serverSideType: bodyExtra.serverSideType || outbound.serverSideType || (ctx && ctx.tree && ctx.tree.serverSideType),
    consumedRoute: bodyExtra.consumedRoute != null ? bodyExtra.consumedRoute : (outbound.consumedRoute || ''),
    initiatorComponentId: bodyExtra.initiatorComponentId || (ctx && ctx.tree && ctx.tree.id) || (ctx && ctx.id) || '',
  }
  const increments = []
  let reader
  let reportsTasks = false
  let detached = false
  // the tasks this stream reported: if it ends or breaks before they do, they are looked for
  const reported = new Set()
  const handle = async (raw) => {
    const line = raw.trim()
    if (!line.startsWith('data:')) return
    const answer = answeredBy(base, JSON.parse(line.slice(5).trim()))
    observeWireVersion(answer)
    for (const p of progressCommandsOf(answer)) reported.add(String(p.taskId))
    if (noteProgress(answer, origin)) reportsTasks = true
    // Its FIRST event decides what it is: nothing is cancelled before, because closing a stream
    // that has not reported its task yet disposes the work on the server, with no trace
    if (isViewStale(view) && !reportsTasks) {
      if (reader && reader.cancel) reader.cancel().catch(() => undefined)
      throw staleResponseError(actionId)
    }
    adoptReferencedSources(answer)
    if (isViewStale(view)) {
      // the screen that started the task is gone: the task goes on in the center
      detached = true
      noteDetachedMessages(answer.messages)
      return
    }
    const inc = withoutProgressCommands(answer)
    if (inc !== answer && isEmptyIncrement(inc)) return
    const consumed = onIncrement ? await onIncrement(inc) : false
    if (!consumed) increments.push(inc)
  }
  const readToTheEnd = async () => {
    if (res.body && res.body.getReader) {
      reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let cut
        while ((cut = buffer.indexOf('\n\n')) >= 0) {
          await handle(buffer.slice(0, cut))
          buffer = buffer.slice(cut + 2)
        }
      }
      if (buffer.trim()) await handle(buffer)
    } else {
      for (const chunk of (await res.text()).split('\n\n')) await handle(chunk)
    }
  }
  try {
    await readToTheEnd()
  } catch (error) {
    if (recover) recoverUnfinishedTasks(origin, reported, error && error.message)
    throw error
  }
  if (recover) recoverUnfinishedTasks(origin, reported)
  if (detached || isViewStale(view)) throw staleResponseError(actionId)
  return increments
}

// the task center's way back to the server: a Cancel (sync) or a re-run of a task's action (stream)
setTaskTransport((kind, origin, body) => (kind === 'cancel'
  ? callMateu((origin && origin.base) || '', body, { isolated: true })
  : runMateuActionSse((origin && origin.base) || '', null, body.route, body.actionId, body.componentState, {
    parameters: body.parameters, serverSideType: body.serverSideType,
    consumedRoute: body.consumedRoute, initiatorComponentId: body.initiatorComponentId,
    ...(body.appState ? { appState: body.appState } : {}),
  })))

/**
 * A mediator whose WRAPPER arrives as a chrome App (ClientSide type App) instead of wrapped in a
 * ServerSide. It is the shape the backend sends today when opening a menu option: the same App as in
 * the bootstrap, but requested for a SUB-route (route below rootRoute). reduceContexts absorbs
 * it as the shell and the context stays empty, so mediatorOf(host) does not detect it and the 2nd load
 * —the one with the real content: the crud's search form + listing— never fires. So it is read from the
 * increment: if it carries an App whose rootRoute is a prefix of the requested route, there is content to fetch.
 *
 * The app root (route === rootRoute) is the shell/home and does NOT go through here: the
 * bootstrap resolves it. Only a navigation below the root needs the second hop.
 */
function mediatorFromShellApp(increment, route) {
  for (const fr of increment?.fragments || []) {
    const c = fr.component
    const md = c?.metadata
    if (c?.type !== 'ClientSide' || md?.type !== 'App') continue
    const rootRoute = md.rootRoute || ''
    if (rootRoute && route && route.startsWith(`${rootRoute}/`)) {
      return {
        rootRoute: md.homeConsumedRoute || rootRoute,
        serverSideType: md.homeServerSideType ?? md.serverSideType,
      }
    }
  }
  return null
}

/** The remote screen a shell's App names as its content (a federated deep link), or null: an App
 *  whose home lives on ANOTHER base than the one asked. */
export function remoteHomeOf(increment, base) {
  for (const fr of (increment && increment.fragments) || []) {
    const c = fr.component
    const md = c && c.metadata
    if (!c || c.type !== 'ClientSide' || !md || md.type !== 'App' || md.variant === 'MEDIATOR') continue
    const home = md.homeBaseUrl
    if (!home || String(home).replace(/\/+$/, '') === String(base || '').replace(/\/+$/, '')) continue
    if (!md.homeServerSideType || md.homeServerSideType === md.serverSideType) continue
    return {
      baseUrl: home,
      homeRoute: md.homeRoute || '',
      consumedRoute: md.homeConsumedRoute || '',
      serverSideType: md.homeServerSideType,
      uriPrefix: md.homeUriPrefix || '',
    }
  }
  return null
}

/** The shell prefix a deep link puts in front of the remote's route (/inventory/stock + /stock →
 *  /inventory); '' when the link does not end with it. */
export function remotePrefixOfDeepLink(requested, homeRoute) {
  const r = String(requested || '').split('?')[0].replace(/\/+$/, '')
  const h = String(homeRoute || '').split('?')[0].replace(/\/+$/, '')
  if (!h || h === '/' || r === h || !r.endsWith(h)) return ''
  return r.slice(0, r.length - h.length)
}

/** Did the load answer the server's «Not found.» (a lone Text, no ServerSide)? */
export function isServerNotFound(ctx) {
  const t = ctx && ctx.tree
  return !!(t && t.type === 'ClientSide' && t.metadata && t.metadata.type === 'Text'
    && /^not found\.?$/i.test(String(t.metadata.text || '').trim()))
}

/** The TERMINAL route of a menu entry inside a group (/gestion/island-host → /island-host),
 *  or null if it hangs from no group. */
export function terminalMenuRouteOf(menu, route) {
  const path = String(route || '').split('?')[0]
  const query = String(route || '').slice(path.length)
  let found = null
  const visit = (options, parent) => {
    for (const o of options || []) {
      const r = o && (o.route || o.path)
      if (!r) continue
      if (parent && r === path && r.indexOf(parent + '/') === 0) found = r.slice(parent.length) + query
      visit(o.submenus || o.submenu, r)
    }
  }
  visit(menu, '')
  return found
}

/**
 * Loads a LOCAL MENU route: the composed one with the serverSideType of the app that declares it (what
 * Vaadin does when the option is chosen); if the server does not recognise it —a RouteLink placed in a
 * group points at an absolute route that is not a menu path— it retries through the terminal one.
 * A route that is not from the menu is loaded as is.
 */
export async function loadMenuRouteInto(base, reg, route, targetId = '', extra = {}) {
  const shell = (reg && reg.shell) || {}
  const option = localMenuOptionOf(shell.menu, route)
  if (!option) return loadRouteInto(base, reg, route, targetId, extra)
  const next = await loadRouteInto(base, reg, route, targetId,
    { ...extra, serverSideType: option.serverSideType || shell.serverSideType })
  const terminal = terminalMenuRouteOf(shell.menu, route)
  if (terminal && isServerNotFound(next.contexts[targetId === '' ? HOST_ID : targetId]))
    return loadRouteInto(base, reg, terminal, targetId, extra)
  return next
}

/**
 * Loads a route INTO the registry and follows the mediator if there is one (crud/island: the 1st load
 * returns the chromeless App; the content arrives with consumedRoute + serverSideType).
 * Returns the new registry. targetId = key of the target context (initiator).
 */
/** The registry without one context (the reducer then starts that context afresh). */
function withoutContext(reg, ctxId) {
  if (!reg?.contexts?.[ctxId]) return reg
  const contexts = { ...reg.contexts }
  delete contexts[ctxId]
  return { ...reg, contexts }
}

export async function loadRouteInto(base, reg, route, targetId = '', extra = {}) {
  // live reload (liveReload.mjs): what was typed travels with the load — a view model is hydrated with
  // it — and is put back over the response, so a definition-only page keeps it
  const liveState = extra && extra.liveState
  if (extra && 'liveState' in extra) {
    const { liveState: _omit, ...rest } = extra
    extra = liveState ? { ...rest, componentState: liveState } : rest
  }
  // the raw INCREMENT is kept: the 1st load of a menu option arrives as a mediator App
  // (ClientSide type App), which reduceContexts routes to the CHROME (shell) and not to the context —
  // mediatorOf(host) does not see it, so the mediator has to be taken from the increment itself.
  // the route's ?query (/x/rates/web/palma?currency=USD) is the SCREEN's parameters: the server
  // reads them off the request URL (RouteSegmentUtils: query > defaults) — the route itself, its
  // outbound and the menu matching stay clean, as before
  const queryAt = String(route || '').indexOf('?')
  const urlQuery = queryAt >= 0 ? String(route).slice(queryAt) : ''
  if (queryAt >= 0) route = String(route).slice(0, queryAt)
  const loadRoute = (b, r, t, e) => loadRouteWithQuery(b, r, t, e, urlQuery)
  let firstIncrement = await loadRoute(base, route, targetId, extra)
  // a page that only sends somewhere else (a record's route whose view returns a URI): the shell
  // goes there in its place, leaving no step in the history (onMateuNavigate)
  const redirect = targetId === '' ? redirectOfLoad(firstIncrement) : null
  if (redirect) return { ...reg, redirect }
  const ctxId = targetId === '' ? HOST_ID : targetId
  let outbound = { route, consumedRoute: '', serverSideType: undefined, baseUrl: base }
  // The route CHAIN (P1): a record whose tabs are pages arrives as one or more NESTED Apps
  // (the master) before the screen of its slot. Each one is a LEVEL (title +
  // tabs), not the shell; its home is followed until the content is reached.
  const shellType = reg && reg.shell ? reg.shell.serverSideType : undefined
  const appLevels = []
  // the route that is really loaded: a master reached on its own (/customers/7) opens its default
  // tab (/customers/7/orders)
  let effectiveRoute = route
  for (let hop = 0; hop < 4; hop++) {
    const split = splitNestedApps(firstIncrement, shellType, route)
    if (!split.levels.length) break
    appLevels.push(...split.levels)
    const home = split.levels[split.levels.length - 1].home
    effectiveRoute = home.route || effectiveRoute
    outbound = { route: effectiveRoute, consumedRoute: home.consumedRoute || '', serverSideType: home.serverSideType, baseUrl: base }
    firstIncrement = await loadRoute(base, effectiveRoute, targetId, {
      ...extra,
      consumedRoute: outbound.consumedRoute,
      serverSideType: outbound.serverSideType,
    })
  }
  // a route load is a NEW screen in that context: nothing of the previous one carries over. A screen
  // answering with no state of its own (a YAML Listing) kept the previous screen's — a mission's
  // `name` became the astronauts' name filter and the list came back empty.
  let next = reduceContexts(withoutContext(reg, ctxId), firstIncrement)
  // the component's ACTIONS (with their sse flag) travel in the mediator's WRAPPER —
  // the content load loses them, so they are kept here
  const wrapperTree = next.contexts[ctxId] && next.contexts[ctxId].tree
  const wrapperActions = (wrapperTree && wrapperTree.actions) || []
  const info = mediatorOf(next.contexts[ctxId]) || mediatorFromShellApp(firstIncrement, effectiveRoute)
  // a deep link / reload of a REMOTE screen (/fed/inventory/stock): the shell answers its App aimed
  // at it and names where it lives (homeBaseUrl + homeRoute + homeServerSideType) — the content is
  // asked to THAT remote, as a menu click would. The shell used to stop there: a blank page.
  const remoteHome = targetId === '' ? remoteHomeOf(firstIncrement, base) : null
  if (remoteHome) {
    registerRemotePrefix(remoteHome.baseUrl, remotePrefixOfDeepLink(effectiveRoute, remoteHome.homeRoute))
    registerRemoteRoute(effectiveRoute, remoteHome)
    outbound = { route: effectiveRoute, consumedRoute: remoteHome.consumedRoute, serverSideType: remoteHome.serverSideType, baseUrl: remoteHome.baseUrl }
    next = reduceContexts(next, await loadRoute(remoteHome.baseUrl, remoteHome.homeRoute, targetId, {
      ...extra,
      consumedRoute: remoteHome.consumedRoute,
      serverSideType: remoteHome.serverSideType,
    }))
  } else if (info) {
    // the home of a mount whose @UI is a crud (route '' or '/', a fresh load): the mediator names
    // the route of its content — the crud's own path
    if ((!effectiveRoute || effectiveRoute === '/') && info.homeRoute) effectiveRoute = info.homeRoute
    outbound = {
      route: effectiveRoute,
      consumedRoute: mediatorConsumedRoute(info, effectiveRoute),
      serverSideType: info.serverSideType,
      baseUrl: base,
      // a crud mounted at the ROOT consumes "": its inner routes (/P-002, /P-002/edit) are
      // composed against the root, not against the record a deep link loaded (mediatorBaseOf)
      mountRoot: !!(info.rootKnown && info.rootRoute === ''),
    }
    next = reduceContexts(
      next,
      await loadRoute(base, effectiveRoute, targetId, {
        ...extra,
        consumedRoute: outbound.consumedRoute,
        serverSideType: outbound.serverSideType,
      }),
    )
  }
  // the context REMEMBERS how it was loaded: outgoing actions rebuild the route fields
  // from here (structural sharing: only this entry's ref changes).
  // sseActionIds: actions announced Action.sse(true) — they go through the /sse endpoint
  next = {
    ...next,
    contexts: {
      ...next.contexts,
      [ctxId]: {
        ...next.contexts[ctxId],
        outbound,
        sseActionIds: wrapperActions.filter((a) => a && a.sse).map((a) => a.id),
        // the page's OWN actions (id + lowered flow): owner first over the action catalogue
        declaredActions: wrapperActions.filter((a) => a && a.id)
          .map((a) => ({ id: a.id, commands: a.commands || null })),
      },
    },
  }
  if (liveState && next.contexts[ctxId]) {
    next = {
      ...next,
      contexts: {
        ...next.contexts,
        [ctxId]: { ...next.contexts[ctxId], state: { ...(next.contexts[ctxId].state || {}), ...liveState } },
      },
    }
  }
  // the app levels (masters) of the HOST screen: one tab bar per level
  if (targetId === '') next = { ...next, appLevels, loadedRoute: effectiveRoute }
  return next
}

/**
 * Loads a @Subresource (subresourceIslandOf) into ITS context: loads it by its type — without the
 * mediator dance: the App wrapping it already says which class it is — with the state the parent seeds,
 * and its OnLoad search (the rows). Returns the new registry.
 */
export async function loadSubresource(base, reg, sub, extra = {}) {
  // an inline island arrived with its tree: nothing to load, its context comes from the node
  if (sub.inline) return registerInlineIsland(base, reg, sub, extra)
  // a MicroFrontend lives in ITS backend (its baseUrl), with the app state it was given
  if (sub.baseUrl) base = sub.baseUrl
  if (sub.appState) extra = { ...extra, appState: { ...(extra.appState || {}), ...sub.appState } }
  const outbound = { route: sub.route, consumedRoute: sub.consumedRoute, serverSideType: sub.serverSideType, baseUrl: base,
    // its declared app state travels with EVERY request it sends, not only its load (requestAppStateOf)
    ...(sub.appState && typeof sub.appState === 'object' ? { appState: sub.appState } : {}),
    // EMBEDDED (MicroFrontend.chrome): every request it sends says so (runMateuAction)
    ...(sub.chrome ? { embeddedChrome: sub.chrome } : {}),
    // a MicroFrontend island never names or moves the host window, chrome or not (a crud row
    // opened inside one replaced the host page's address)
    ...(sub.windowless ? { windowless: true } : {}) }
  // a MicroFrontend the host resolved (resolve = SERVER) brings the answer to its load: no request;
  // its actions and triggers still go to ITS baseUrl (outbound, below) — with the trust the browser
  // would have given it fetched: a remote the app does not trust through the untrusted strip (S12)
  let answer
  try {
    answer = sub.resolved ? answeredBy(base, sub.resolved) : await loadRoute(base, sub.route, sub.id, {
    ...extra,
    consumedRoute: sub.consumedRoute,
    serverSideType: sub.serverSideType,
    componentState: sub.componentState || {},
    ...(sub.chrome ? { embeddedChrome: sub.chrome } : {}),
  // a micro frontend's load is a block of the page: whatever happens to it reports in ITS box
  // (loadSubresources), never in the page-wide error band
  }, sub.windowless ? { quiet: true } : {})
  } catch (error) {
    // a micro frontend that fails says so INSIDE its own box (its load is quiet: no page band);
    // any other subresource is reported by the error band (onSettle) and rethrown, as before
    if (!sub.windowless || isStaleResponse(error)) throw error
    return reduceContexts(reg, surfaceFailureIncrement(sub.id, error))
  }
  // a WHOLE APP answers (a MicroFrontend embedding an app: its shell App, not a page) — it is not
  // this page's shell (reduced, it replaced the host's menu and chrome) and its shell features (context
  // pickers, header actions, shortcuts, idle warning…) are its own — or a PAGE that only a whole page
  // can draw (a crud or any mediator, a listing page, a page template): shown as itself, on its own
  // page, framed (embeddedAppOf → the content's app frame)
  const app = sub.resolved || !sub.windowless ? null : embeddedAppOf(answer, sub)
  if (app) {
    return { ...reg, contexts: { ...reg.contexts, [sub.id]: { id: sub.id, kind: 'island', tree: { type: 'ServerSide', id: sub.id, children: [] }, state: {}, data: {}, dirty: false, outbound, embeddedApp: app } } }
  }
  let next = reduceContexts(reg, sub.chrome || sub.windowless ? withoutWindowCommands(answer) : answer)
  // what the parent gave it (its scope) travels with every inner page it loads later
  if (isEmbeddedMediator({ outbound })) outbound.seed = sub.componentState || {}
  next = { ...next, contexts: { ...next.contexts, [sub.id]: { ...next.contexts[sub.id], outbound } } }
  next = await runSurfaceOnLoad(next, sub.id, sub.route, sub.componentState, extra)
  // an embedded island leaves the window as the HOST named it: its load does not take the host's
  // title (nor its history push) away from the chains that apply them after loading the blocks
  if (sub.chrome || sub.windowless) next = { ...next, effects: { ...next.effects, ...hostWindowEffectsOf(reg) } }
  return next
}

/** The OnLoad triggers of a surface just loaded (a list's `search`), with the state it was given. */
async function runSurfaceOnLoad(reg, surfaceId, route, seed, extra) {
  let next = reg
  for (const triggerActionId of onLoadTriggers(next.contexts[surfaceId])) {
    const ctx = next.contexts[surfaceId]
    const listing = listingOf(ctx)
    const componentState = { ...(seed || {}), ...(ctx.state || {}), page: 0, size: (listing && listing.pageSize) || 10 }
    const increment = await runMateuAction(ctx.outbound.baseUrl, ctx, route, triggerActionId, componentState, extra)
    if (increment) next = reduceContexts(next, increment)
  }
  return next
}

/**
 * A list in a tab MOVES inside the tab: New, a row's record, Edit, Back answer a state-only fragment
 * whose `_route` is the inner page to load. The list's own context loads it; the page around it,
 * its address and its title stay as they are. The registry unchanged when nothing moved.
 */
async function followSurfaceRoute(previousState, reg, surfaceId, increment, extra) {
  const ctx = reg.contexts[surfaceId]
  if (!isEmbeddedMediator(ctx)) return reg
  const outbound = ctx.outbound
  const innerRoute = routeFlipOf(previousState, ctx, increment)
  if (!innerRoute) return reg
  const seed = outbound.seed || {}
  const answer = await loadRoute(outbound.baseUrl, innerRoute, surfaceId, {
    ...extra,
    consumedRoute: outbound.consumedRoute,
    serverSideType: outbound.serverSideType,
    componentState: { ...seed, ...(ctx.state || {}) },
  })
  // a new page in that context: nothing of the previous one carries over
  let next = reduceContexts(withoutContext(reg, surfaceId), withoutWindowCommands(answer))
  if (!next.contexts[surfaceId]) return reg
  clearNestedSelection(surfaceId)
  next = { ...next, contexts: { ...next.contexts, [surfaceId]: { ...next.contexts[surfaceId], outbound } } }
  return runSurfaceOnLoad(next, surfaceId, innerRoute, seed, extra)
}

/** The app a MicroFrontend's answer is (its fragment is a ClientSide App: the app's shell), or null:
 *  {src, title, height} — src is the app's own page (where "Open this app on its own" goes). */
export function embeddedAppOf(answer, sub) {
  const frames = ((answer && answer.fragments) || []).map((f) => f && f.component).filter(Boolean)
  const app = frames.find((c) => c.type === 'ClientSide' && c.metadata && c.metadata.type === 'App' && c.metadata.variant !== 'MEDIATOR')
  // the page: its ServerSide, or — a definition-only YAML route — its ClientSide Form itself
  const page = frames.find((c) => c.type === 'ServerSide') || frames.find((c) => c !== app && c.metadata && c.metadata.type === 'Form')
  const first = page && page.type === 'ServerSide' ? (page.children || [])[0] : null
  const form = page && findByType(page, 'Form')
  const wholePage = !!page && (
    !!(first && first.metadata && first.metadata.type === 'App' && first.metadata.variant === 'MEDIATOR')
    || !!(form && form.metadata && form.metadata.template)
    || !!pageListingNodeOf(page))
  if (!app && !wholePage) return null
  const base = String((sub && sub.baseUrl) || '').replace(/\/+$/, '')
  const route = String((sub && sub.route) || '')
  const raw = app ? (base || route || app.metadata.route || '/') : base + (route.startsWith('/') || !route ? route : '/' + route)
  const src = /^(https?:)?\/\//i.test(raw) || raw.startsWith('/') ? raw : '/' + raw
  // the frame's accessible name (axe frame-title, Explorer F5): the app's title, the page's (its
  // form's, a crud listing's), else the page it frames — never an unnamed «frame»
  const listing = page && pageListingNodeOf(page)
  const title = (app && app.metadata.title)
    || (form && form.metadata && form.metadata.title)
    || (listing && listing.metadata && listing.metadata.title)
    || src || '/'
  return { src: src || '/', title: String(title), height: app ? '36rem' : '40rem' }
}

/** The window effects of the registry an embedded island was loaded into: what the HOST's answer
 *  said about the window (its title, its history push), kept across the island's own answers. */
function hostWindowEffectsOf(reg) {
  const effects = (reg && reg.effects) || {}
  return { docTitle: effects.docTitle == null ? null : effects.docTitle, urlPush: effects.urlPush == null ? null : effects.urlPush }
}

/**
 * Loads the @Subresources the content leaves in view and that are not loaded yet (those of the
 * active tab: what is in another tab waits until it is opened). One that fails stays as a
 * gap: it does not bring the screen down.
 */
/**
 * An action of a surface that is neither the host nor the island (a MicroFrontend): posted to that
 * surface with its own state and outbound (route, consumed route, server-side type, base), and the
 * increment reduced into the registry. Returns the new registry (the chain re-projects the content).
 */
export async function runSurfaceAction(reg, surfaceId, actionId, parameters, extra = {}) {
  const ctx = reg && reg.contexts && reg.contexts[surfaceId]
  if (!ctx || !actionId) return reg
  const outbound = ctx.outbound || {}
  // OWNER FIRST, then the app's action catalogue: a flow (`steps`) the surface declares — or the
  // catalogue's, when it does not declare the id — runs HERE, with no round trip (like the host's,
  // runMateuAction's pageFlowOf): a catalogue «Go to the home» inside an embedded page navigated
  // nowhere, the server got it instead
  const flow = pageFlowOf(reg, actionId, { state: { ...(ctx.state || {}), ...(parameters || {}) }, appState: extra.appState || {} }, surfaceId)
  const increment = flow
    ? { commands: flow, fragments: [], messages: [] }
    : await runMateuAction(outbound.baseUrl, ctx, outbound.route || '', actionId, withSurfaceSelection(ctx.state || {}, ctx, surfaceId),
      { ...extra, parameters: parameters || {} })
  if (!increment) return reg
  // the increment is reduced AS the surface's (initiator): its MarkAsClean/Dirty land on it and the
  // bus events it emits carry it as their source
  // (a list in a tab neither names nor moves the window: a server that says so is not followed)
  const outcome = flow ? 'ok' : answerOutcomeOf(increment)
  let next = reduceContexts(reg, isEmbeddedMediator(ctx) ? withoutWindowCommands(increment) : increment, { initiator: surfaceId })
  const toasts = [...(next.effects.toasts || [])]
  // where the surface's answer (or flow) sends the page: the reductions below must not lose it
  const navigate = next.effects.navigate || null
  // what it emitted (a DispatchEvent, a CloseModal with an event) reaches every subscriber of the
  // page — the host, the other islands — by @SubscribeTo scope; their answers are reduced too
  const delivered = await deliverBusEvents(next, next.effects.events || [], { base: outbound.baseUrl, appState: extra.appState })
  // nothing delivered = the SAME registry back: its toasts are the ones already taken (twice on screen)
  if (delivered !== next) toasts.push(...(delivered.effects.toasts || []))
  next = delivered
  const moved = await followSurfaceRoute(ctx.state, next, surfaceId, increment, extra)
  if (moved !== next) toasts.push(...(moved.effects.toasts || []))
  next = moved
  // the answer drew another page IN the surface (a list in a tab, back from its form): what just
  // arrived asks for its OnLoad load, as the host's does — the list came back with no rows
  const drawn = next.contexts[surfaceId]
  if (moved === delivered && drawn && drawn.tree && ctx.tree && drawn.tree.id !== ctx.tree.id) {
    const loadedAgain = await runSurfaceOnLoad(next, surfaceId, outbound.route || '', {}, extra)
    next = { ...loadedAgain, effects: next.effects }
  }
  // the ConfirmDialogs the answer RETURNED: the chain asks them, then runs the pick on this surface
  const returnedConfirms = returnedConfirmDialogsOf(increment)
  // an answer that re-rendered the host brings fresh inline islands: register them (no I/O)
  next = await ensureInlineIslands(outbound.baseUrl, next, extra)
  return { ...next, effects: { ...next.effects, toasts, returnedConfirms, outcome, navigate: navigate || next.effects.navigate || null } }
}

/**
 * An INLINE island's context, from the node it arrived as (inlineIslandOf): its tree, its state
 * (initialData), and the outbound an action from it needs — the host's route and consumed route
 * (what the web client's nested mateu-component sends: its ux's) with ITS serverSideType, so the
 * server instantiates the island's class and answers to its id (the initiator). Then its OnLoad
 * triggers, like a loaded surface's. No request is made for the island itself.
 */
export async function registerInlineIsland(base, reg, sub, extra = {}) {
  const node = sub.inline
  // an island inside another surface talks to the backend of that surface, under its route
  const host = (sub.parentId && (reg.contexts || {})[sub.parentId]) || (reg.contexts || {})[HOST_ID] || {}
  const hostOutbound = host.outbound || {}
  const outbound = {
    route: hostOutbound.route || '',
    consumedRoute: hostOutbound.consumedRoute || '',
    serverSideType: sub.serverSideType || node.serverSideType,
    baseUrl: hostOutbound.baseUrl != null ? hostOutbound.baseUrl : base,
  }
  const previous = (reg.contexts || {})[sub.id]
  let next = {
    ...reg,
    contexts: {
      ...reg.contexts,
      [sub.id]: {
        id: sub.id,
        kind: 'island',
        tree: node,
        // a re-render of the host re-sends the island with its CURRENT state: it wins over what the
        // previous incarnation held
        state: withInitialValues(node, { ...((previous && previous.state) || {}), ...(sub.componentState || {}) }),
        // an EmbeddedView island brings the data its page's fragment would (a lookup's
        // `<field>-label`): it has no fragment of its own — the stored id used to be shown raw
        data: { ...((previous && previous.data) || {}), ...(node.data && typeof node.data === 'object' ? node.data : {}) },
        dirty: false,
        outbound,
      },
    },
  }
  for (const triggerActionId of onLoadTriggers(next.contexts[sub.id])) {
    const ctx = next.contexts[sub.id]
    const increment = await runMateuAction(outbound.baseUrl, ctx, outbound.route, triggerActionId, ctx.state || {}, extra)
    if (increment) next = reduceContexts(next, increment, { initiator: sub.id })
  }
  return next
}

/** Every inline island of the host tree (inlineIslandOf), in document order. */
export function inlineIslandsOf(tree) {
  const out = []
  const walk = (n, isRoot) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) { n.forEach((x) => walk(x, false)); return }
    if (!isRoot && n.type === 'ServerSide') {
      const inline = inlineIslandOf(n)
      if (inline) out.push(inline)
      return // another surface: its own islands are its business
    }
    for (const v of Object.values(n)) if (v && typeof v === 'object') walk(v, false)
  }
  walk(tree, true)
  return out
}

/** Registers the host's inline islands that have no context yet (after a host re-render). */
export async function ensureInlineIslands(base, reg, extra = {}) {
  const host = (reg.contexts || {})[HOST_ID]
  let next = reg
  for (const inline of inlineIslandsOf(host && host.tree)) {
    if (!next.contexts[inline.id]) next = await registerInlineIsland(base, next, inline, extra)
  }
  // new surfaces on the page: their shortcuts and rules count from now on (keys.mjs, rules.mjs)
  if (next !== reg) noteRegistry(next)
  return next
}

// ── the event bus (@SubscribeTo) across the page's surfaces ──────────────────────────────────────
//
// Vaadin dispatches a real DOM CustomEvent and each component's trigger decides by scope; here the
// surfaces are registry contexts, so the bus is a walk over them. `source` is the context that
// emitted (the reducer stamps the initiator). The listener's trigger says what it hears:
//   DOCUMENT (default)  anything, whoever sent it;
//   COMPONENT `from`    only an emitter NAMED `from` (@Emits(name), else its serverSideType);
//   SELF                what bubbles up from inside it — an island of the host is inside the host;
//                       a surface also hears what it emits itself.

/** The emitter's name on the bus: @Emits(name), else its class (what the web stamps as __source). */
export function busSourceNameOf(ctx) {
  const tree = ctx && ctx.tree
  return (tree && (tree.emitsName || tree.serverSideType)) || ''
}

/** Is `innerId` a surface INSIDE `outerId` (the host contains every island; a surface contains itself)? */
export function surfaceWithin(reg, innerId, outerId) {
  if (!innerId || !outerId) return false
  if (innerId === outerId) return true
  if (outerId === HOST_ID) return true // every other context of the registry lives in the host's page
  const outer = (reg.contexts || {})[outerId]
  return !!(outer && outer.tree && inlineIslandsOf(outer.tree).some((i) => i.id === innerId))
}

/** The [{ ctxId, actionId }] a bus event reaches, by each listener's @SubscribeTo scope. */
export function busSubscribersOf(reg, event, { skipHost = false } = {}) {
  const out = []
  const contexts = (reg && reg.contexts) || {}
  const sourceCtx = event.source ? contexts[event.source] : null
  const sourceName = busSourceNameOf(sourceCtx)
  for (const ctxId of Object.keys(contexts)) {
    if (skipHost && ctxId === HOST_ID) continue
    const ctx = contexts[ctxId]
    for (const t of ((ctx && ctx.tree && ctx.tree.triggers) || [])) {
      if (t.type !== 'OnCustomEvent' || t.eventName !== event.name || !t.actionId) continue
      const scope = String(t.source || 'DOCUMENT').toUpperCase()
      if (scope === 'COMPONENT' && !(t.from && sourceName && t.from === sourceName)) continue
      if (scope === 'SELF' && !(event.source && surfaceWithin(reg, event.source, ctxId))) continue
      out.push({ ctxId, actionId: t.actionId })
    }
  }
  return out
}

/**
 * Runs the subscribed actions of every surface a bus event reaches (busSubscribersOf) and reduces
 * their answers; the event's detail travels as the action's parameters (plus `__source`, like the
 * web's). `skipHost`: the host's own subscribers are run by the caller (runMateuAction.js does, with
 * its listing paging) — the islands' are not. Returns the new registry; its effects are the last
 * answer's, with every toast of the round accumulated.
 */
export async function deliverBusEvents(reg, events, { base, appState, skipHost = false } = {}) {
  let next = reg
  const toasts = []
  for (const event of events || []) {
    for (const { ctxId, actionId } of busSubscribersOf(next, event, { skipHost })) {
      const ctx = next.contexts[ctxId]
      if (!ctx) continue
      const outbound = ctx.outbound || {}
      const detail = event.detail && typeof event.detail === 'object' ? event.detail : {}
      const sourceName = busSourceNameOf(next.contexts[event.source])
      const parameters = { ...detail, ...(sourceName && detail.__source == null ? { __source: sourceName } : {}) }
      const increment = await runMateuAction(outbound.baseUrl != null ? outbound.baseUrl : base, ctx, outbound.route || '',
        actionId, { ...(ctx.state || {}), ...detail }, { appState, parameters })
      if (!increment) continue
      next = reduceContexts(next, increment, { initiator: ctxId })
      toasts.push(...(next.effects.toasts || []))
    }
  }
  return next === reg ? reg : { ...next, effects: { ...next.effects, toasts } }
}

export async function loadSubresources(base, reg, blocks, extra = {}) {
  let next = reg
  // a loaded surface may hold surfaces of its own (withSubresources marks them with their parent):
  // a few rounds, each one over the content as filled so far — every surface asked once
  const tried = new Set()
  for (let round = 0; round < 5; round++) {
    const shown = round === 0 ? blocks : withSubresources(blocks, next.contexts)
    const pending = pendingSubresourcesOf(shown, next.contexts).filter((sub) => !tried.has(sub.id))
    if (!pending.length) break
    for (const sub of pending) {
      tried.add(sub.id)
      try {
        next = await loadSubresource(base, next, sub, extra)
      } catch (ignored) { /* the error band already reports it (onSettle) */ }
    }
  }
  if (next !== reg) noteRegistry(next)
  return next
}

/** The answer a micro frontend that could not be loaded paints in its own box: a danger Notice
 *  with what went wrong (the classified failure's words, else the renderer's own). */
export function surfaceFailureIncrement(id, error) {
  const reason = error && error.failure && error.failure.message
  const text = reason ? `${chromeText('surfaceUnavailable')} ${reason}` : chromeText('surfaceUnavailable')
  return {
    commands: [],
    messages: [],
    fragments: [{
      targetComponentId: id,
      action: 'Replace',
      component: { type: 'ServerSide', id, serverSideType: '', actions: [], triggers: [], children: [
        { type: 'ClientSide', id: `${id}-failure`, children: [], metadata: { type: 'Notice', theme: 'danger', text } },
      ] },
      state: {},
    }],
  }
}

/**
 * Which backend a surface was loaded from, or undefined if not known yet.
 *
 * An island is loaded with `loadRouteInto`, which receives the base as an argument: the chain that
 * fires it knows the context id, not the pod. By asking the HOST (the default value)
 * the island is loaded from wherever the screen containing it came from, which is always what it wants.
 */
export function baseOf(reg, ctxId = HOST_ID) {
  const ctx = reg && reg.contexts && reg.contexts[ctxId]
  return ctx && ctx.outbound ? ctx.outbound.baseUrl : undefined
}

// ── federated menus ────────────────────────────────────────────────────────────────────────
//
// A shell declares sections served by ANOTHER pod: `RemoteMenu("/_workflow")`. The tree arriving
// in the bootstrap carries those options marked `remote` and WITHOUT children — the children belong
// to the pod, and they have to be fetched. Until now this renderer did not do it: it painted the
// label the shell had written and nothing below, which reads as "that service has no screens"
// instead of "nobody has asked it".
//
// What follows is the easy half. The other is in navigation: an entry brought from another pod
// can only be loaded by calling THAT pod, and this bridge always called the shell's base. That is
// why each adopted option is recorded in `remoteRoutes`, and the navigation chain looks up
// there where it has to go. Without that second half, expanding the menu is worse than not expanding it:
// entries appear that lead nowhere when clicked.

/** Menu route → where it really lives. Filled by expandRemoteMenus; read by navigation. */
const remoteRoutes = new Map()

// A remote's screens live UNDER its mount's prefix in the shell (`routePrefix`: /inventory), as the
// shell's server reads a deep link (/fed/inventory/stock → the Inventory remote's /stock): its menu
// leaves are spliced with the prefix in front (adoptRemote), so the address, a reload and a shared
// link name the remote — they used to lose it (/fed/stock) and a reload broke. The remote itself
// knows its routes WITHOUT the prefix: it is taken off every request sent to that base.
const remotePrefixes = new Map()

// The routes a remote answers with, as IT knows them (its menu's, groups included), by base. A remote's own
// routes may already live under the mount's prefix — a RemoteMenu in a field named like the remote's own top
// group: routePrefix /intranet, routes /intranet/avisos — and then they are spliced as they are and must be
// asked for as they are: taking the prefix off asked the remote for /avisos, which it does not have.
const remoteNativeRoutes = new Map()

function nativeRouteOf(base, route) {
  const own = remoteNativeRoutes.get(String(base || ''))
  if (!own || !own.size) return false
  const path = String(route == null ? '' : route).split('?')[0]
  const lead = path[0] === '/' ? path : '/' + path
  for (const r of own) {
    if (lead === r || lead.indexOf(r + '/') === 0) return true
  }
  return false
}

function registerNativeRoute(base, route) {
  const r = String(route || '').split('?')[0].replace(/\/+$/, '')
  if (!base || !r || r === '/') return
  const key = String(base)
  if (!remoteNativeRoutes.has(key)) remoteNativeRoutes.set(key, new Set())
  remoteNativeRoutes.get(key).add(r[0] === '/' ? r : '/' + r)
}

/** `route` with `prefix` in front, unless it already lives under it (or there is no prefix). */
export function prefixedRoute(prefix, route) {
  const p = String(prefix || '').replace(/\/+$/, '')
  const r = String(route == null ? '' : route)
  if (!p || p === '/') return r
  const path = r.split('?')[0]
  const norm = path && path[0] !== '/' ? '/' + path : path
  if (norm === p || norm.indexOf(p + '/') === 0) return r
  const rest = r && r[0] !== '/' ? '/' + r : r
  return p + (rest === '/' ? '' : rest)
}

/** The route as the remote at `base` knows it: its prefix in the shell taken off. */
export function routeForRemote(base, route) {
  const prefix = remotePrefixes.get(String(base || ''))
  const r = String(route == null ? '' : route)
  if (!prefix) return r
  // one of the remote's own routes (or under one): it already carried the prefix, so it keeps it
  if (nativeRouteOf(base, r)) return r
  const lead = r[0] === '/' ? r : '/' + r
  if (lead === prefix || lead.indexOf(prefix + '?') === 0) return lead.slice(prefix.length) || ''
  return lead.indexOf(prefix + '/') === 0 ? lead.slice(prefix.length) : r
}

/** Records the prefix a remote's screens live under in the shell (no-op without one). */
export function registerRemotePrefix(base, prefix) {
  const p = String(prefix || '').replace(/\/+$/, '')
  if (base && p && p !== '/') remotePrefixes.set(String(base), p[0] === '/' ? p : '/' + p)
}

/** A base url that names a static bundle's MANIFEST (a RemoteMenu to a statically deployed
 *  domain), not a Mateu server — the web's bundleStore.isStaticBundleUrl. */
export function isStaticBundleBase(base) {
  const path = String(base || '').split('#')[0].split('?')[0]
  return /\.json$/i.test(path)
}

/** What a request to a static remote fails with: it is not a server. */
export function staticRemoteError(base, route) {
  const error = new Error(route != null
    ? 'mateu: the static bundle ' + base + ' does not answer the route "' + route + '"'
    : 'mateu: ' + base + ' is a static bundle, not a Mateu server')
  error.mateuStaticRemote = true
  return error
}

/**
 * Where a route lives, or undefined if the shell itself serves it.
 *
 * It also matches by PREFIX, with the longest registered entry that fits: only MENU routes reach the
 * registry (`/workflow/processes`), and everything hanging from them —a process's
 * detail, `/new`, `/{id}/edit`— lives in the same pod. Without this, a deep-link to
 * `/workflow/processes/<id>` went to the shell's backend, which answers "Not found.".
 */
export function remoteRouteOf(route) {
  if (route == null) return undefined
  const bare = String(route).replace(/^\//, '')
  const exact = remoteRoutes.get(route) || remoteRoutes.get(bare)
  if (exact) return exact
  let best = null
  let bestLength = -1
  for (const [registered, descriptor] of remoteRoutes) {
    const prefix = String(registered).replace(/^\//, '')
    if (!prefix || prefix.length <= bestLength) continue
    if (bare === prefix || bare.indexOf(prefix + '/') === 0) {
      best = descriptor
      bestLength = prefix.length
    }
  }
  return best || undefined
}

/**
 * Records which pod a route that did NOT come from the menu goes to: the navigation requested by a
 * remote widget (the inbox badge's link emits navigation-requested with its baseUrl and its
 * serverSideType). A route the menu already registered stays as it is — the menu rules.
 */
export function registerRemoteRoute(route, descriptor) {
  if (!route || !descriptor || !descriptor.baseUrl || remoteRouteOf(route)) return false
  const entry = {
    baseUrl: descriptor.baseUrl,
    consumedRoute: descriptor.consumedRoute || '',
    serverSideType: descriptor.serverSideType,
    uriPrefix: descriptor.uriPrefix || '',
  }
  remoteRoutes.set(route, entry)
  remoteRoutes.set(String(route).replace(/^\//, ''), entry)
  return true
}

const childrenOf = (option) => option.submenus || option.submenu || []

/** The remote options of the tree, at any depth.
 *  It does not descend INTO a remote one: whatever hangs from it belongs to the pod, which has not answered yet. */
function collectRemoteMenus(menu, found = []) {
  for (const option of menu || []) {
    if (option.remote) found.push(option)
    else if (childrenOf(option).length) collectRemoteMenus(childrenOf(option), found)
  }
  return found
}

/** The menu of the App a pod answers with, or null if it did not answer with one. */
function appMenuOf(increment) {
  for (const fragment of (increment && increment.fragments) || []) {
    const md = (fragment.component && fragment.component.metadata) || {}
    if (fragment.component && fragment.component.type === 'ClientSide' && md.type === 'App') {
      return { menu: md.menu || [], route: md.route || '', serverSideType: md.serverSideType }
    }
  }
  return null
}

/**
 * Marks the leaves brought from a pod with where that pod lives.
 *
 * Only those without their own `baseUrl`: a pod can federate in turn, and its response already comes
 * resolved. A group is not marked, it is walked — what navigates is the leaf.
 */
function adoptRemote(menu, option, app) {
  const serverSideType = option.serverSideType ? option.serverSideType : app.serverSideType
  // only the prefix the SERVER declares (routePrefix: where it reads the remote's deep links), not
  // the option's path — a remote mounted as a menu path keeps its routes as they come
  const prefix = option.routePrefix ? mountPrefix(option) : ''
  registerRemotePrefix(option.baseUrl, prefix)
  for (const child of menu || []) {
    if (child.baseUrl) continue
    // under the mount's prefix in the shell (see remotePrefixes); the raw route stays registered too
    const raw = child.route || child.path || ''
    // a raw route already under the prefix is the remote's own: asked for as it is (see remoteNativeRoutes)
    if (prefix && raw && prefixedRoute(prefix, raw) === raw) registerNativeRoute(option.baseUrl, raw)
    if (prefix) {
      if (child.route) child.route = prefixedRoute(prefix, child.route)
      if (child.path) child.path = prefixedRoute(prefix, child.path)
    }
    if (childrenOf(child).length) {
      adoptRemote(childrenOf(child), option, app)
      // The group belongs to the pod too: whatever hangs from its route and is none of its leaves —the
      // page of ONE task, /forms/task/<id>, under the group /forms whose leaves are /forms/tasks
      // and /forms/executions— lives in the same pod. It is what the shell's server claims
      // (RemoteMenuHandler.claimLength counts every menu route, groups included); without
      // this that deep-link went to the shell's backend, which answers "Not found.". Only as a
      // fallback prefix: remoteRouteOf keeps the longest registered entry, so a leaf
      // still beats the group containing it. The group is not marked: what navigates is the leaf.
      registerGroupRoute(child.route || child.path || '', option, app, serverSideType)
      continue
    }
    child.baseUrl = option.baseUrl
    child.consumedRoute = app.route || ''
    child.serverSideType = serverSideType
    child.uriPrefix = option.route
    const descriptor = {
      baseUrl: option.baseUrl,
      consumedRoute: app.route || '',
      serverSideType,
      uriPrefix: option.route,
    }
    // By the route as is, and by the one navigation will see when shellNavOf strips the
    // parent's prefix. Two keys for the same entry is cheaper than rebuilding
    // here the calculation the nav does, and having them drift apart later.
    const route = child.route || child.path || ''
    remoteRoutes.set(route, descriptor)
    remoteRoutes.set(String(route).replace(/^\//, ''), descriptor)
    if (raw && raw !== route && !remoteRoutes.has(raw)) {
      remoteRoutes.set(raw, descriptor)
      remoteRoutes.set(String(raw).replace(/^\//, ''), descriptor)
    }
  }
}

/** The route of a pod's group, registered as a prefix; that of an already registered leaf is not overwritten. */
function registerGroupRoute(route, option, app, serverSideType) {
  const bare = String(route || '').replace(/^\//, '')
  if (!bare || remoteRoutes.has(bare)) return
  const descriptor = {
    baseUrl: option.baseUrl,
    consumedRoute: app.route || '',
    serverSideType,
    uriPrefix: option.route,
  }
  remoteRoutes.set('/' + bare, descriptor)
  remoteRoutes.set(bare, descriptor)
}

function spliceRemote(menu, answers, sections = false, depth = 0) {
  const out = []
  for (const option of menu || []) {
    if (option.remote) {
      const app = answers.get(option)
      // HIDDEN remote (`@Menu @Hidden RemoteMenu`, visible:false on the wire): its routes are
      // registered all the same —a deep-link or a reload under them has to go to its pod— but it
      // contributes nothing to the menu, not even the label if the pod did not answer.
      // HIDDEN remote (`@Menu @Hidden RemoteMenu`, visible:false on the wire): its routes are
      // registered all the same —a deep-link or a reload under them has to go to its pod— and its
      // entries stay in the tree, hidden: they are not painted (shellNavOf), but a page under
      // them has its breadcrumbs. If the pod did not answer, the placeholder stays, hidden too.
      if (option.visible === false) {
        if (app) {
          adoptRemote(app.menu, option, app)
          // grouped as a visible one would be (navTree.ts does the same), then hidden
          const shaped = sections && depth === 0 ? asSection(app.menu, option) : app.menu
          out.push(...markHidden(labelledByShell(shaped, option)))
        } else {
          out.push(option)
        }
        continue
      }
      if (app) {
        adoptRemote(app.menu, option, app)
        // HAMBURGER_SECTIONS: a pod mounted at the first level is ONE section whatever it
        // answers (asSection, navTree.mjs); otherwise, the label the shell declared names the
        // pod's entry, or groups its entries (labelledByShell)
        const entries = sections && depth === 0 ? asSection(app.menu, option) : app.menu
        out.push(...labelledByShell(entries, option))
      } else {
        // The pod did not answer. The section stays, disabled and saying why: an empty section
        // is understandable, one that disappears looks like it never existed.
        out.push(unavailableMount(option))
      }
    } else if (childrenOf(option).length) {
      out.push({ ...option, submenus: spliceRemote(childrenOf(option), answers, sections, depth + 1) })
    } else {
      out.push(option)
    }
  }
  return out
}

/**
 * Asks each pod for its menu and puts it where its option was.
 *
 * In parallel, and one failing pod does not bring down the rest: its section stays as it was instead of
 * taking down the ones that did answer. With `sections` (HAMBURGER_SECTIONS) each pod
 * mounted at the first level stays as a single section (asSection).
 */
export async function expandRemoteMenus(menu, { sections = false } = {}) {
  const remotes = collectRemoteMenus(menu)
  if (!remotes.length) return menu
  // the remotes the SHELL's app names may receive the token; those a remote names may not
  trustDeclaredRemoteBases(remotes.map((option) => option.baseUrl || ''))
  const answers = new Map()
  await Promise.all(remotes.map(async (option) => {
    try {
      const increment = await callMateu(option.baseUrl || '', {
        route: option.route || '',
        actionId: '',
        consumedRoute: '_empty',
        initiatorComponentId: (option.baseUrl || '') + '#' + (option.route || ''),
        parameters: option.params || {},
        // its failure is ITS section's: no error band or "offline" for the whole app
      }, { quiet: true, isolated: true, timeoutMillis: 20000 })
      const app = appMenuOf(increment)
      if (app) answers.set(option, app)
    } catch (e) {
      // Silent on purpose (quiet/isolated): the section stays unavailable (spliceRemote).
    }
  }))
  // two sources claiming the same route: the later registration wins without a word — say so
  for (const collision of routeCollisionsOf(menu, answers, remotes)) {
    console.warn(routeCollisionMessage(collision))
  }
  return spliceRemote(menu, answers, sections)
}
