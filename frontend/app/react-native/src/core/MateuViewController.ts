import { echoed, sameText, sentState, type SentState } from './echo.ts';
import { defaultOrigin, type ActionOrigin } from './actionOrigin.ts';
import { saneWireTree } from './wireTree.ts';
import { recordTiming, timed } from './timing.ts';
import { embeddedAppExtrasOf, type EmbeddedAppExtras } from './embeddedAppExtras.ts';
import { evaluateExpression, interpolate, interpolateUrl } from './expressions.ts';
import { rowColumnsOf, rowErrors, rowGridsOf, rowValidationsOf, type RowErrors } from './gridRows.ts';
import { applyClientRules, ruleRequiredErrorsOf } from './clientRules.ts';
import { isStaleScreenError } from './buildSkew.ts';
import { isLeaveAction } from './leaveActions.ts';
import { actionFlagsOf, actionTargetOf, appHomeOf, innerRouteOf, nestedAppChromeOf, type NestedAppChrome, buttonActionClaimed, floatingIntentOf, notificationToastOf, valueChangeActionsOf, type ValueChangeTrigger, fieldErrorsOf, namedEventOf, orchestratorOf, ownsAction, seedSearchDefaults, seedSearchFromRoute, routeQueryOf, subscriptionParameters, toastOf, triggerPlanOf, onlyFields, claimOnLoad } from './componentContext.ts';
import { evalCondition } from './legacyCondition.ts';
import { asArray, detailLabel, errorText, getByPath, isErrorAnswer, str, trimSlashes } from './viewWire.ts';
import { MateuSession, type NavTarget } from './MateuSession.ts';
import { setAppLocale, uiLocale } from './money.ts';
import { externalAuthHeaders, jsonBodyOf, restSourceCallOf, throughRestInterceptor } from './restFetch.ts';
import { hasRestSourceInterceptor, type RestSourceCall } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/http/restInterceptor.ts';
import { declaresJson, jsonSafeContext } from './jsonTemplate.ts';
import { resolvedPageTitle } from './windowTitle.ts';
import { composedPage, retitled } from './composedPage.ts';
import { announce, announceLive } from '../a11y/a11y.ts';
import { presentDocument } from './documentEffects.ts';
import type { FileDownloadData } from './documents.ts';
import { isTimedOnLoad, PollingScheduler } from './polling.ts';
import { streamOutcomeReader } from './streamOutcome.ts';
import { unconfirmedStepUpOf, UnconfirmedStepUpError } from './stepUp.ts';
import { isFormRoute, mediatorMove, serverSideState } from './uxRules.ts';
import { isDev } from '../api/MateuApiClient.ts';
import { isClientRunnable, resolveAction, resolveFlowCommand, type ShellAction } from './shellFlows.ts';
import { evaluateCondition, FLOW_COMMAND, flowOfCommands, runFlow, type FlowData, type FlowHost, type FlowOutcome, type FlowRun } from '../shared/mateuLib.ts';
import { confirmationAskedOf, confirmationOf, withResolvedTexts } from './actionConfirmation.ts';
import { busyAnnouncement, busyPresentation, type BusyAction, type BusyPresentation } from './busyButton.ts';
import { finishedAnnouncement, progressOf, type TaskAction, type TaskEvent } from './taskCenter.ts';
import { inboxChangeOf } from './inbox.ts';
import { classifyFailure, describeFailure, ExternalServiceError, isIdempotentAction } from './requestPolicy.ts';
import { fieldErrorTarget, serviceFieldErrorsOf, serviceMessageOf } from './serviceErrors.ts';
import { connectivity } from './connectivity.ts';
import { actionIdInWords, actionShortcutsOf } from './keyShortcuts.ts';
import { ANONYMOUS_OWNER, newIdempotencyKey, OUTBOX_TEXTS, outboxRecoveryTexts, shouldQueue, type QueuedRequest } from './offlineQueue.ts';
import type { ToastAction } from './componentContext.ts';
import { declaredPageSizeIn, effectivePageSize } from './listingControls.ts';
import { HOST_SAVE_MARKER, isBoundOverlayAction, withBoundState, withHostSaveIslands, type HostSaveIsland } from './recordEditing.ts';

/** The action whose answer an increment is (a streamed task's Retry runs it again). */
export interface IncrementOrigin {
  actionId: string;
  parameters: Json;
  /** The tasks this stream reported (to fail the ones it left running). */
  taskIds?: Set<string>;
}

/** Diagnostics only in development builds (a release build must not log user data). */
const devLog = (...args: unknown[]): void => {
  if (isDev()) console.log(...args);
};

type Json = Record<string, any>;

export interface PageBanner {
  theme?: string;
  title?: string;
  description?: string;
  hasCloseButton?: boolean;
  timeoutSeconds?: number;
}

export interface RenderedView {
  /** The root component to render (null while loading). */
  component: unknown | null;
  /** The state the component tree renders against (fragment state / initialData). */
  state: Json;
  data: unknown;
  loading: boolean;
  error: string | null;
  /** Bumped on every (re)render so React hosts can key remounts. */
  version: number;
  /** What the answer's envelope (the ServerSide component the tree came in) said of the page —
   *  its page type and declared width — and whether the view answers for an orchestrator it was
   *  reached through (a crud's record, an editable view's model). The web hosts size the page with it; the phone ignores it. */
  envelope?: { pageType?: string; pageWidth?: string; viaMediator: boolean };
}

/** Crud-mediator submits (validationRequired on the mediator — see CrudActionsBuilder). */
const BUBBLED_SUBMIT_ACTIONS = new Set(['create', 'create-and-stay', 'save', 'update']);

/**
 * Per-view session/navigation state and the UIIncrement applier — the React Native port of the
 * proven AppContext (JavaFX / IntelliJ plugin): navigate/runAction → applyIncrement → fragments
 * (component / data-only / state-only navigation) + messages + commands + appState. Pure
 * TypeScript, no React imports — a thin React host subscribes through [onRender]/[onData].
 */
export class MateuViewController {
  readonly session: MateuSession;

  currentRoute = '';
  currentConsumedRoute = '';
  currentServerSideType = '';
  currentComponentId = 'ux_main';
  /** Live component state: field editors write here; actions send it. */
  currentComponentState: Json = {};

  /** The mediator's inner route currently rendered (stay-in-place detection). */
  /** The crud mediator's inner route this screen's own load seeded (`null`: its load carried none). */
  private currentInnerRoute: string | null = null;
  /** The sst this view was NAVIGATED with (crud orchestrator) — bubbling fallback. */
  private navigationServerSideType = '';
  private orchestratorServerSideType = '';
  /** Guards the bare-App-shell unwrap against a misresolving backend bouncing us forever. */
  private appShellHops = 0;
  private orchestratorComponentRoute = '';

  // Action metadata of the currently-loaded server-side component.
  private currentComponentActions: string[] = [];
  /** The full wire actions of the current component (owner of an id, before the catalogue). */
  private currentActionDefs: ShellAction[] = [];
  private offShortcuts: (() => void) | undefined;
  /** Nesting of flows applied client-side, bounded so a flow running itself cannot loop. */
  private flowDepth = 0;
  private actionValidationRequired: Record<string, boolean> = {};
  private actionRowsSelectedRequired: Record<string, boolean> = {};
  private actionConfirmation: Record<string, Json> = {};
  /**
   * What an action sends as its state: the view's own, over what its mediator's host seeded (an
   * island's `stayId`) — the server rebuilds the mediator from it, and without it answered as if no
   * stay were open (the passport scan then belonged to nobody). Edits always win.
   */
  private actionState(): Json {
    return this.mediatorConsumed !== undefined && Object.keys(this.mediatorSeed).length
      ? { ...this.mediatorSeed, ...this.currentComponentState }
      : this.currentComponentState;
  }

  /** The state a mediator's host seeded it with, sent on loads of the mediator's own routes. */
  private mediatorSeed: Json = {};
  private mediatorConsumed: string | undefined = undefined;
  /** Streamed actions the mediator this view came through declared (see the MEDIATOR hop). */
  private inheritedSse: Record<string, boolean> = {};
  /** Actions answered as a STREAM of increments (`ActionDto.sse` — a LongTask). */
  private actionSse: Record<string, boolean> = {};
  private actionBubble: Record<string, boolean> = {};
  /** @RestAction/@RestData: actions whose descriptor makes the client fetch an external REST
   *  endpoint instead of dispatching to the Mateu server (keyed by action id). */
  private actionRestData: Record<string, Json> = {};
  private actionTimeout: Record<string, number> = {};
  private actionIdempotent: Record<string, boolean> = {};
  private actionJs: Record<string, string> = {};
  private actionOffline: Record<string, boolean> = {};
  private actionFieldsToValidate: Record<string, string[]> = {};
  private actionCustomEvent: Record<string, { eventName: string; detail: unknown }> = {};
  /** How often each OnLoad trigger of THIS screen fired (its `times`: 1 by default, 0 = unlimited),
   *  counted across in-place re-renders of the same screen — the web's onLoadTimes.ts. */
  private onLoadFired = new Map<string, number>();
  private onLoadScreen = '';
  private userWroteSinceRender = false;
  /** The fields the user wrote, until the server says another value for them. */
  private editedKeys = new Set<string>();
  /** What the request whose answer is being applied left with (core/echo.ts). */
  private answering: SentState | null = null;
  /** That answer found something typed since: the screen isn't clean, whatever it says. */
  private typedSince = false;
  /** The actions in flight on this view (a second press of the same one is ignored until it answers). */
  private pending = new Set<string>();
  private pendingListeners = new Set<() => void>();
  /** How each run in flight started (busyButton.ts): a press shows its control busy, a shortcut or a
   *  trigger the page-wide bar; a background run nothing. */
  private pendingRuns = new Map<string, { pressed: boolean; background: boolean }>();
  /** Each declared action's busy label / background flag (busyButton.ts). */
  private actionBusy: Record<string, BusyAction> = {};

  /**
   * The view that opened the overlay this view is the content of (its host sets it from the
   * overlay's opener). A selector picked in a lookup's dialog answers `value-changed` /
   * `data-changed` events that, on the web, BUBBLE out of the dialog to the form holding the field:
   * here they land on this opener (see applyBubblingEvent).
   */
  openerController: MateuViewController | null = null;

  /**
   * The view this one is an ISLAND of (set by the island's host) and the islands drawn inside this
   * one: a host's validated action (Save) posts the state of those that take part in its save
   * (`_islands`, core/recordEditing.ts), and their edits are the page's unsaved changes.
   */
  hostView: MateuViewController | null = null;
  readonly islandViews = new Set<MateuViewController>();

  /** Its `_hostSave` key: the path in its host's state it posts under ('' = not taking part). */
  hostSaveKey(): string {
    const key = this.actionState()[HOST_SAVE_MARKER];
    return typeof key === 'string' ? key : '';
  }

  /** Whether it has drawn something (a lazy island never opened has not). */
  islandLoaded(): boolean {
    return !!this.view.component;
  }

  /** Its own current form state (markers included: the server ignores the `_` keys of a level). */
  islandState(): Json {
    return { ...this.actionState() };
  }

  /**
   * A bound overlay's Apply (core/recordEditing.ts): the content's form written into this view's
   * state under `path`, as unsaved changes — persisted only by this view's own Save.
   */
  applyBoundState(path: string, contentState: Json): void {
    this.currentComponentState = withBoundState(this.currentComponentState, path, contentState);
    this.userWroteSinceRender = true;
    this.markUnsaved();
    if (!this.applyRulesAndRepublish()) this.publish({ ...this.view, state: { ...this.currentComponentState } });
  }

  /** This view has unsaved changes whatever its own tracking says (an applied overlay, an island's edit). */
  markUnsaved(): void {
    this.setDirty(true, true);
  }

  /** The @Fab buttons of the App shell this view was opened through (see renderComponentFragment). */
  appFabs: { fabs: Json[]; route: string; consumedRoute: string; serverSideType: string } | null = null;

  /**
   * The shell extras of an App this view was opened through (an embedded app: a MicroFrontend or an
   * island answering an App) — its context selectors, header actions and bell, drawn by the host in
   * a compact bar above the content (an embedded app has no drawer). See core/embeddedAppExtras.
   */
  appExtras: EmbeddedAppExtras | null = null;

  /** The title and tabs of a TABS App this view was opened through (see nestedAppChromeOf): drawn
   *  by the host above the screen; a tab navigates this view. */
  nestedApp: NestedAppChrome | null = null;

  /**
   * Runs an APP-LEVEL action (a header action of an embedded app) against the app class, on its
   * root route — the rail the web's header actions use; its answer (messages, commands, a drawer)
   * applies to this view.
   */
  async runAppExtrasAction(actionId: string): Promise<void> {
    const app = this.appExtras;
    if (!app || !actionId) return;
    const route = app.rootRoute ?? app.homeRoute ?? '';
    try {
      const increment = await this.session.api.runAction({
        route,
        consumedRoute: route || '_empty',
        actionId,
        serverSideType: app.serverSideType || null,
        initiatorComponentId: 'ux_main',
        embeddedChrome: this.embeddedChrome,
        componentState: {},
        appState: this.session.appState,
        parameters: {},
      });
      this.applyIncrement(increment as Json);
    } catch (e) {
      this.session.notify(null, describeFailure(e, connectivity.isOnline), 'error');
    }
  }

  /** Runs an app-level @Fab action against the app class that declared it; its answer applies here. */
  async runAppFab(actionId: string): Promise<void> {
    const app = this.appFabs;
    if (!app || !actionId) return;
    try {
      const increment = await this.session.api.runAction({
        route: app.route,
        consumedRoute: app.consumedRoute,
        actionId,
        serverSideType: app.serverSideType || null,
        initiatorComponentId: 'ux_main',
        embeddedChrome: this.embeddedChrome,
        componentState: {},
        appState: this.session.appState,
        parameters: {},
      });
      this.applyIncrement({ ...(increment as Json), fragments: [] });
    } catch (e) {
      this.session.notify(null, describeFailure(e, connectivity.isOnline), 'error');
    }
  }

  /** Whether `actionId` is waiting for its answer (its control shows busy). */
  isPending(actionId: string): boolean {
    return this.pending.has(actionId);
  }

  /** Listens to the in-flight set (usePendingAction); returns the unsubscribe. */
  subscribePending(listener: () => void): () => void {
    this.pendingListeners.add(listener);
    return () => {
      this.pendingListeners.delete(listener);
    };
  }

  /**
   * The action `actionId` as the busy state reads it (its `busyLabel`, `background`): this view's
   * declaration, else the view it bubbles to (the button is drawn here, the action declared there).
   */
  busyActionOf(actionId: string): BusyAction | null {
    return this.actionBusy[actionId] ?? this.bubbleTo?.busyActionOf(actionId) ?? null;
  }

  /**
   * What the control of `actionId` (labelled `label`; null/blank when icon-only) shows while its run
   * is in flight — busyButton.ts: a pressed run shows its control busy (spinner, busy label), a run
   * started otherwise (a shortcut) does not. Null while the action is not in flight.
   */
  busyOf(actionId: string, label: string | null): BusyPresentation | null {
    if (!this.pending.has(actionId)) return null;
    const run = this.pendingRuns.get(actionId);
    const action = this.busyActionOf(actionId);
    return busyPresentation({
      action: run?.background ? { ...(action ?? {}), background: true } : action,
      label,
      pressed: run?.pressed ?? true,
    });
  }

  private setPending(actionId: string, on: boolean, run?: { pressed: boolean; background: boolean }): void {
    if (on) {
      this.pending.add(actionId);
      if (run) this.pendingRuns.set(actionId, run);
    } else {
      this.pending.delete(actionId);
      this.pendingRuns.delete(actionId);
    }
    for (const l of [...this.pendingListeners]) l();
  }
  private currentValidations: Json[] = [];
  /** Client-side rules of the current component (RuleMapper wire shape). */
  private currentRules: Json[] = [];

  /** Rule-driven field attribute overrides (SetAttributeValue): fieldId → {hidden, disabled, …}. */
  fieldAttributes: Record<string, Json> = {};

  /** @Emits name stamped as __source on dispatched events. */
  private emitsName = '';
  /** OnValueChange triggers of the current component. */
  private valueChanges: ValueChangeTrigger[] = [];
  /** @AutoSave: debounced action fired after edits. */
  private autoSave: { actionId: string; debounceMillis: number } | null = null;
  private autoSaveTimer: ReturnType<typeof setTimeout> | undefined;

  /** Action-returned banners (UIIncrementDto.banners) — cleared on navigation. */
  actionBanners: PageBanner[] = [];

  /** How each field on screen takes the focus (its input registers it), and the field a rejected
   *  save asked to focus — the first invalid one — once it is drawn. */
  private fieldFocus: Record<string, () => void> = {};
  /** Whether each field on screen has the focus now (the inputs that can say it). */
  private fieldFocused: Record<string, () => boolean> = {};
  private focusRequest: string | null = null;
  /** The field a rejected save asked to REVEAL (A3): every tab strip holding it selects the tab it
   *  sits in as it draws (outermost first), so the field is drawn and can take the focus. `seq`
   *  tells one refusal from the next (the same field refused twice is revealed twice). */
  revealRequest: { fieldId: string; seq: number } | null = null;

  private requestFocus(fieldId: string | null): void {
    this.focusRequest = fieldId;
    this.revealRequest = fieldId ? { fieldId, seq: (this.revealRequest?.seq ?? 0) + 1 } : null;
  }

  /** Whether a rejected save asked for the focus of a field that is still to be drawn. */
  get focusAsked(): boolean {
    return this.focusRequest !== null;
  }

  registerFieldFocus(fieldId: string, focus: () => void, isFocused?: () => boolean): void {
    if (!fieldId) return;
    this.fieldFocus[fieldId] = focus;
    if (isFocused) this.fieldFocused[fieldId] = isFocused;
    if (this.focusRequest === fieldId) {
      this.focusRequest = null;
      setTimeout(focus, 50);
    }
  }

  /** Inline field validation errors (fieldId → message), consumed by the field renderers. */
  fieldErrors: Record<string, string> = {};
  /** A grid edited in its rows: its broken cells (row key → column → message), shown in the cells. */
  rowErrors: Record<string, RowErrors> = {};
  /** The grids of this view edited in their rows that carry cell constraints. */
  private currentRowGrids: ReturnType<typeof rowGridsOf> = [];

  /** Unsaved-changes tracking (@ConfirmOnNavigationIfDirty). */
  trackDirty = false;
  dirty = false;
  onDirtyChanged: (dirty: boolean) => void = () => {};

  /** Host rendering listener. */
  onRender: (view: RenderedView) => void = () => {};
  /** Detail navigations (row → detail/new/edit) open as a NEW screen through this; unset → in place. */
  detailOpener: ((target: NavTarget) => void) | null = null;
  /** Host hook: go to `target` on the native stack — back to it when it is already there, else
   *  pushed (or taking the top's place when `replaceTop`). */
  stackNavigator: ((target: NavTarget, replaceTop: boolean) => void) | null = null;
  /**
   * A view that does not own the window: an island inside a page, an overlay's content, an embedded
   * micro frontend. Its SetWindowTitle / its page title never reach the app bar (the web's
   * embeddedChrome rule) — it used to rename the bar after the first embedded page and keep it.
   */
  windowless = false;
  /** The screen's host, told each title the screen gives itself (the stack's back bar shows it). */
  onTitle: ((title: string) => void) | null = null;
  /** An embedded micro frontend's chrome (MicroFrontend.chrome): sent on every request, so the
   *  remote's server leaves the window commands out (RunActionRqDto.embeddedChrome). */
  embeddedChrome: string | undefined = undefined;

  /** Listing id → the page its listing shows now (what an agent reading the screen gets, core/agentScreen.ts). */
  listingPages: Record<string, unknown> = {};
  /** Listing id → how an agent drives its search box, filters, pager and rows (set by the listing). */
  listingDrivers: Record<string, import('./agentScreen.ts').ListingDriver> = {};

  /** The listing `id` shows `data` now (it repainted with it). */
  noteListing(id: string, data: unknown, driver?: import('./agentScreen.ts').ListingDriver): void {
    this.listingPages[id] = data;
    if (driver) this.listingDrivers[id] = driver;
  }

  /** The window title this screen shows (SetWindowTitle, or the page's own once resolved). */
  get shownTitle(): string {
    return this.windowTitle;
  }

  private dataHandlers: Record<string, (data: unknown) => void> = {};
  /** Field-scoped data (lookup `search-<field>` results arrive as `{ <fieldId>: page }`). */
  private fieldDataHandlers: Record<string, (data: unknown) => void> = {};
  private view: RenderedView = { component: null, state: {}, data: null, loading: false, error: null, version: 0 };

  /** Periodic refresh: timed OnLoad + OnSuccess triggers, tied to the screen (generation). */
  private readonly polling = new PollingScheduler(
    (actionId) => {
      if (!this.session.onScreen) return; // a UI the hub keeps hidden: it refreshes when it is back
      if (actionId === 'search') this.seedSearchState();
      // Like every trigger, silent: a failure logs, never a toast — and a BACKGROUND refresh: the
      // "waiting for the server" bar does not show for it (core/serverActivity.ts)
      void this.runAction(actionId, undefined, true, true);
    },
    undefined,
    (condition) => this.evalValidationCondition(condition),
  );
  /** Set by navigations/mounts: the next ServerSide render is a NEW screen even if it looks the same. */
  private freshScreen = true;

  constructor(session: MateuSession) {
    this.session = session;
  }

  /** The host unmounted this view: pending timed triggers must not fire. */
  dispose(): void {
    // the actions this view's flows were waiting for: the flows end cancelled
    for (const cancel of Array.from(this.flowWaits)) cancel();
    this.disposed = true;
    this.session.withdrawNotice(this.invalidKey);
    this.session.noteDirty(this, false);
    this.offShortcuts?.();
    this.offShortcuts = undefined;
    this.polling.stop();
    if (this.autoSaveTimer) clearTimeout(this.autoSaveTimer);
  }

  get rendered(): RenderedView {
    return this.view;
  }

  registerDataHandler(id: string, handler: (data: unknown) => void): void {
    if (id) this.dataHandlers[id] = handler;
  }

  registerFieldDataHandler(fieldId: string, handler: (data: unknown) => void): void {
    if (fieldId) this.fieldDataHandlers[fieldId] = handler;
  }

  unregisterFieldDataHandler(fieldId: string): void {
    delete this.fieldDataHandlers[fieldId];
  }

  /**
   * A container inside this view a fragment may be aimed at by id (`<list field>-container`, where
   * the server answers a list field's row editor): its handler gets the fragment's component, state
   * and data instead of the view being replaced (the web's applyFragment by container id).
   */
  registerContainer(containerId: string, handler: (component: Json | null, state: Json | null, data: unknown) => void): () => void {
    if (!containerId) return () => undefined;
    this.containerHandlers[containerId] = handler;
    return () => {
      if (this.containerHandlers[containerId] === handler) delete this.containerHandlers[containerId];
    };
  }
  private containerHandlers: Record<string, (component: Json | null, state: Json | null, data: unknown) => void> = {};

  /**
   * The view an action this one does not own goes to, with this view's state as
   * `parameters.initiatorState` — the web's bubbling out of a nested mateu-component. Set by the host
   * of a component drawn INSIDE another view (a list field's row editor: its Save / Cancel / Next are
   * the holder form's `<field>_save` …, and the edited row rides as the initiator state).
   */
  bubbleTo: MateuViewController | null = null;

  // ── navigation / actions ────────────────────────────────────────────────────────────

  async initialLoad(route: string): Promise<void> {
    this.publish({ ...this.view, loading: true, error: null });
    const snapshotKey = this.snapshotKeyOf(route ?? '', '_empty', '');
    let fromSnapshot = false;
    try {
      // the screen this load answered last time, at once — the fresh answer replaces it
      const snapshot = snapshotKey ? await this.session.snapshots!.get(snapshotKey) : null;
      if (snapshot) {
        this.currentRoute = route ?? '';
        this.applySnapshot(snapshot);
        fromSnapshot = true;
        recordTiming('first screen', Date.now() - this.loadStarted, 'snapshot');
      }
      const increment = await timed(`load ${route || '/'}`, () => this.viaOffline(
        { route: route ?? '', consumedRoute: '_empty', actionId: '', serverSideType: null, initiatorComponentId: 'ux_main', componentState: {}, parameters: {} },
        () => this.session.api.initialLoad(route, this.session.appState)));
      this.currentRoute = route ?? '';
      this.freshScreen = true;
      this.applyLoad(increment as Json);
      if (!fromSnapshot) recordTiming('first screen', Date.now() - this.loadStarted, 'network');
      if (snapshotKey) void this.session.snapshots!.put(snapshotKey, increment);
    } catch (e) {
      // a snapshot on screen stays there when the network fails (as an offline copy)
      if (!fromSnapshot) this.publish({ ...this.view, loading: false, error: errorText(e) });
      else if (this.view.loading) this.publish({ ...this.view, loading: false });
    }
  }

  async navigate(route: string, consumedRoute: string, serverSideType: string): Promise<void> {
    this.publish({ ...this.view, loading: true, error: null });
    const snapshotKey = this.snapshotKeyOf(route ?? '', consumedRoute ?? '', serverSideType ?? '');
    let fromSnapshot = false;
    const enter = () => {
      this.currentRoute = route ?? '';
      this.currentConsumedRoute = consumedRoute ?? '';
      this.currentServerSideType = serverSideType ?? '';
      this.navigationServerSideType = serverSideType ?? '';
      this.currentComponentState = {};
      this.actionBanners = []; // action banners don't survive page navigations
    };
    try {
      const snapshot = snapshotKey ? await this.session.snapshots!.get(snapshotKey) : null;
      if (snapshot) {
        enter();
        this.applySnapshot(snapshot);
        fromSnapshot = true;
      }
      const seed = (consumedRoute ?? '') === this.mediatorConsumed ? { ...this.mediatorSeed } : {};
      const increment = await timed(`load ${route || '/'}`, () => this.viaOffline(
        { route: route ?? '', consumedRoute: consumedRoute ?? '', actionId: '', serverSideType: serverSideType ?? null, initiatorComponentId: 'ux_main', componentState: seed, parameters: {} },
        () => this.session.api.navigate(route, consumedRoute, serverSideType, this.session.appState, seed, this.embeddedChrome)));
      enter();
      this.freshScreen = true;
      this.applyLoad(increment as Json);
      if (this.view.loading) this.publish({ ...this.view, loading: false });
      if (snapshotKey) void this.session.snapshots!.put(snapshotKey, increment);
    } catch (e) {
      if (!fromSnapshot) this.publish({ ...this.view, loading: false, error: errorText(e) });
      else if (this.view.loading) this.publish({ ...this.view, loading: false });
    }
  }

  private applyingSnapshot = false;
  /** While the screen in the address bar applies the answer to its own load: going elsewhere from here
   *  is a redirect, which leaves no step in the history (an embedded view's page is a step to come back to). */
  private redirecting = false;

  /** The answer to this view's own load. */
  private applyLoad(increment: Json): void {
    this.redirecting = !this.windowless;
    try {
      this.applyIncrement(increment);
    } finally {
      this.redirecting = false;
    }
  }

  /** Paints a snapshot: no OnLoad trigger, no polling — the fresh answer that follows does that. */
  private applySnapshot(snapshot: Json): void {
    this.applyingSnapshot = true;
    try {
      this.applyIncrement(snapshot);
    } finally {
      this.applyingSnapshot = false;
    }
  }

  /** When this controller was created: the clock of its first screen. */
  private readonly loadStarted = Date.now();

  /** A load's snapshot key — none for a static bundle (answered on the device anyway) or a UI that
   *  signs in (the host passes no snapshots then). */
  private snapshotKeyOf(route: string, consumedRoute: string, serverSideType: string): string | null {
    const snapshots = this.session.snapshots;
    if (!snapshots || this.session.api.local) return null;
    return snapshots.keyOf(route, consumedRoute, serverSideType);
  }

  /** How to cancel the actions this view's flows wait for (dispose). */
  private readonly flowWaits = new Set<() => void>();
  private disposed = false;

  /**
   * Runs a declared flow that WAITS (a `Flow` command, flowSteps.ts) on this view: each RunAction
   * comes back through {@link runActionOutcome} with its checks (validation, confirmation, step-up,
   * the double-submit guard); the pressed control stays busy for the whole flow (its own action id
   * is pending meanwhile, so a second press is ignored).
   */
  private async runWaitingFlow(actionId: string, flow: FlowData, parameters: Json | undefined, within?: FlowRun): Promise<FlowOutcome> {
    const generation = this.polling.currentGeneration;
    const scope = () => ({
      state: { ...this.currentComponentState, ...(parameters ?? {}) },
      data: (this.view.data ?? {}) as Json,
      appState: (this.session.appState ?? {}) as Json,
      appData: {},
      route: ((this.view.data as Json | undefined)?.['_routeParams'] ?? {}) as Json,
    });
    const host: FlowHost = {
      owner: 'view:' + (this.currentComponentId || 'main') + ':' + (this.bubbleTo ? 'nested' : 'top'),
      apply: async (command): Promise<'stay' | 'closed'> => {
        const resolved = resolveFlowCommand(command as Json, scope());
        // a Navigate the browser runs leaves like a menu click: unsaved changes ask first
        if (flowNavigationLeavesApp(resolved) && this.session.anyUnsavedChanges()) {
          if (!(await this.confirmDiscard())) return 'stay';
          this.setDirty(false);
        }
        this.handleCommand(resolved);
        return 'stay';
      },
      run: (id, actionParameters, run) => new Promise<FlowOutcome>((resolve) => {
        let done = false;
        const settle = (outcome: FlowOutcome) => {
          if (done) return;
          done = true;
          this.flowWaits.delete(cancel);
          resolve(outcome);
        };
        const cancel = () => settle('cancelled');
        this.flowWaits.add(cancel);
        this.runActionOutcome(id, actionParameters as Json | undefined, false, false, undefined, run)
          .then(settle, () => settle('error'));
      }),
      flowOf: (id) => {
        const action = resolveAction(id, this.currentActionDefs, this.session.actionCatalogue.get());
        const commands = action?.commands as Json[] | undefined;
        return waitingFlowOf(commands) ?? flowOfCommands(commands as never);
      },
      condition: (expr) => evaluateCondition(expr, scope()),
      alive: () => !this.disposed && this.polling.currentGeneration === generation,
      warn: (message) => devLog('[Mateu] flow:', message),
      fail: (_code, message) => {
        console.warn('[mateu] flow:', message);
        this.session.notify(null, 'These steps stopped: the way they are defined has a mistake.', 'error');
      },
    };
    return runFlow(flow, host, { id: actionId, within });
  }

  /** Runs an action; resolves whether it went through (a kanban move puts its card back otherwise). */
  async runAction(actionId: string, parameters?: Json, silent = false, background = false,
                  origin?: ActionOrigin): Promise<boolean> {
    return (await this.runActionOutcome(actionId, parameters, silent, background, origin)) === 'ok';
  }

  /**
   * Runs an action and says how it ended, once its answer was applied: `ok`, `error` (refused by
   * a check, a failed request, an answer carrying any error message) or `cancelled` (a declined
   * question or step-up, a second press, a screen left, a queued request). A flow that waits
   * (flowSteps.ts) goes on from it.
   */
  async runActionOutcome(actionId: string, parameters?: Json, silent = false, background = false,
                         origin?: ActionOrigin, run?: FlowRun): Promise<FlowOutcome> {
    // where it came from: the caller's say, else a silent run is a trigger's and the rest a press
    const told = defaultOrigin(origin, silent);
    // a bound overlay's Apply / Cancel is the client's (core/recordEditing.ts): never sent
    if (isBoundOverlayAction(actionId)) return (await this.session.boundOverlayAction(actionId)) ? 'ok' : 'error';
    // No double submit: a second press of an action still in flight is dropped (a slow Save sent
    // twice saved twice). Triggers (silent) and reads (a type-ahead search) are never held back.
    const exclusive = !silent && !isIdempotentAction(actionId, this.actionIdempotent[actionId]);
    if (exclusive && this.pending.has(actionId)) return 'cancelled';
    if (!exclusive) return this.runActionNow(actionId, parameters, silent, background, told, run);
    this.setPending(actionId, true, { pressed: told.kind === 'click', background });
    try {
      return await this.runActionNow(actionId, parameters, silent, background, told, run);
    } finally {
      this.setPending(actionId, false);
    }
  }

  private async runActionNow(actionId: string, parameters: Json | undefined, silent: boolean, background = false,
                             actionOrigin?: ActionOrigin, run?: FlowRun): Promise<FlowOutcome> {
    // Dirty guard on discarding actions (Cancel on an edit form).
    // The host may confirm asynchronously; a synchronous confirm hook keeps it simple here.
    if (this.trackDirty && this.dirty && isLeaveAction(actionId, this.currentComponentActions)) {
      const proceed = await this.confirmDiscard();
      if (!proceed) return 'cancelled';
      this.setDirty(false);
    }

    // Bulk actions (@Action(rowsSelectedRequired)): don't dispatch on an empty selection —
    // same client-side guard (and message) as the web's mateu-component.
    if (this.actionRowsSelectedRequired[actionId] === true) {
      const selection = this.currentComponentState['crud_selected_items'];
      if (!Array.isArray(selection) || selection.length === 0) {
        this.session.notify(null, 'You first need to select some rows', 'warning');
        return 'error';
      }
    }

    // Client-side validation: flagged actions and bubbled crud submits (the mediator's flags are
    // invisible to us — its validating set is stable framework knowledge).
    const requiresValidation =
      this.actionValidationRequired[actionId] === true ||
      (!this.ownsAction(actionId) && BUBBLED_SUBMIT_ACTIONS.has(actionId));
    // ONE Save across levels: a validated action carries the islands taking part in this view's save
    const requestState = () => (requiresValidation ? withHostSaveIslands(this.actionState(), this.islandViews as Iterable<HostSaveIsland>) : this.actionState());
    if (requiresValidation) {
      const errors = onlyFields(this.collectFieldErrors(), this.actionFieldsToValidate[actionId]);
      const hadErrors = Object.keys(this.fieldErrors).length > 0;
      this.fieldErrors = {};
      this.rowErrors = {};
      // fixed since the last attempt: the old messages go (they stayed under a now-valid field)
      if (hadErrors && Object.keys(errors).length === 0) {
        this.publish({ ...this.view, state: { ...this.currentComponentState }, version: this.view.version + 1 });
      }
      if (Object.keys(errors).length > 0) {
        this.fieldErrors = errors;
        this.rowErrors = Object.fromEntries(Object.entries(this.collectRowErrors()).filter(([fieldId]) => fieldId in errors));
        // the focus goes to the first rejected field (the web's focusFirstInvalidField), drawn anew
        // by the publish below
        this.requestFocus(Object.keys(errors)[0] ?? null);
        // the version bump remounts the field tree — render against the EDITED state
        this.publish({ ...this.view, state: { ...this.currentComponentState }, version: this.view.version + 1 });
        // the message is under each field, by its label: a summary here could only name the fields
        // by their ids (`missionId: Cannot be empty`), which mean nothing to whoever is filling it in
        const summary = 'Check the marked fields.';
        this.notifyInvalid(summary);
        // A toast is a visual affordance: a screen-reader user gets no indication that the save
        // was refused. Speak it (each field's name carries its error, src/a11y).
        announce(`There are validation errors. ${summary}`);
        return 'error';
      }
      this.withdrawInvalid();
    }
    // what is sent now is judged again (a trigger's own request judges nothing)
    if (actionOrigin?.kind !== 'trigger') this.forgetRefusals();

    // an action this nested view does not own goes up to the view it is drawn in, carrying our state
    if (this.bubbleTo && !this.ownsAction(actionId)) {
      return this.bubbleTo.runActionOutcome(actionId, { ...(parameters ?? {}), initiatorState: { ...this.currentComponentState } }, silent, background, actionOrigin, run);
    }

    // @Action(confirmationRequired): ask first, with the declared texts — same order as the web's
    // mateu-component (selection guard, validation, then the question).
    const asking = this.actionConfirmation[actionId];
    const askedCtx = { state: this.currentComponentState, data: this.view.data, appState: this.session.appState, appData: this.session.appData };
    const confirmation = asking && confirmationOf(withResolvedTexts(asking, (t) => interpolate(t, askedCtx)), confirmationAskedOf(asking, actionId, this.view.component, this.currentComponentState, parameters), uiLocale());
    if (confirmation && !(await this.session.confirmAction(confirmation))) return 'cancelled';

    // @Action(js = …) runs in the CLIENT and never reaches the server method. The web runs it only
    // where the page opted in (RunJS is off by default); a native app has no page to run it in, so it
    // is always off here — said once on the console, as the web says it, and nothing is sent.
    if (this.actionJs[actionId] !== undefined) {
      console.warn(`[mateu] RunJS is off: the client-side script of "${actionId}" was not run (the mobile app runs no page scripts).`);
      return 'error';
    }

    // an action declared with a customEvent dispatches it (heard by @SubscribeTo) instead of
    // reaching the server — the web's mateu-component rule
    const customEvent = this.actionCustomEvent[actionId];
    if (customEvent) {
      this.session.dispatchEvent(customEvent.eventName, customEvent.detail);
      return 'ok';
    }

    // @RestAction/@RestData: call the external REST endpoint CLIENT-SIDE instead of dispatching to
    // the Mateu server — fetch + merge the response into the state + toast (fires on click for a
    // @RestAction button, and on mount for @RestData via its OnLoad trigger's __restdata__ action).
    const rest = this.actionRestData[actionId];
    if (rest) {
      return this.handleRestAction(rest, actionId, parameters);
    }

    // A declared FLOW (the page's own `actions:` lowered to commands) or, for an id the page does
    // NOT declare, the app's ACTION catalogue — owner first. Either runs here with no round-trip; a
    // RunAction inside the flow comes back through this method and resolves the same way.
    const resolved = resolveAction(actionId, this.currentActionDefs, this.session.actionCatalogue.get());
    if (isClientRunnable(resolved) && this.flowDepth < 8) {
      // a flow that WAITS (3.5): step by step (flowSteps.ts), each RunAction back through here
      const waiting = waitingFlowOf(resolved!.commands as Json[] | undefined);
      if (waiting) return this.runWaitingFlow(actionId, waiting, parameters, run);
      if (resolved!.commands && resolved!.commands.length) {
        let left = false;
        this.flowDepth++;
        try {
          // a NavigateTo of the flow lands on the record it names (`orders/${state.id}`), like on the web
          const flowContext = { state: this.currentComponentState, parameters, data: this.view.data, appState: this.session.appState };
          for (const cmd of resolved!.commands) {
            const command = resolveFlowCommand(cmd as Json, flowContext);
            // a Navigate the BROWSER runs leaves like a menu click: unsaved changes (a MarkDirty
            // step of the same flow included) ask first — the web's leaveToRoute (W-3). A server's
            // NavigateTo never asks: the server decided to leave.
            if (flowNavigationLeavesApp(command) && this.session.anyUnsavedChanges()) {
              if (!(await this.confirmDiscard())) { left = true; break; }
              this.setDirty(false);
            }
            this.handleCommand(command);
          }
        } finally {
          this.flowDepth--;
        }
        return left ? 'cancelled' : 'ok';
      }
      if (resolved!.restAction) {
        return this.handleRestAction(resolved!.restAction as Json, actionId, parameters);
      }
    }

    // the run goes to the server now: the pressed control shows its busy label (the web's
    // pressedControl.ts hears it here) and the label is said ONCE — never its end (busyButton.ts)
    // a declared background action (`background`, an autosave) is not waited for either: uncounted
    background = this.noteRunStarts(actionId, background);

    const generation = this.polling.currentGeneration;
    const sent = sentState(this.screenKey(), this.currentComponentState);
    let queueable: { request: QueuedRequest; key: string } | null = null;
    try {
      if (this.actionSse[actionId]) {
        // a LongTask: each progress increment is applied as it arrives — its Progress commands feed
        // the session's task center, which outlives this screen
        const origin: IncrementOrigin = { actionId, parameters: parameters ?? {}, taskIds: new Set() };
        const answers = streamOutcomeReader();
        try {
          await this.session.api.runActionStream(
          {
            route: this.currentRoute,
            consumedRoute: this.currentConsumedRoute,
            actionId,
            serverSideType: this.resolveActionTarget(actionId) || null,
            initiatorComponentId: this.currentComponentId,
            embeddedChrome: this.embeddedChrome,
            origin: actionOrigin,
            componentState: requestState(),
            appState: this.session.appState,
            parameters: parameters ?? {},
          },
          (increment) => {
            answers.note(increment);
            this.streamPartOf = this.screenKey();
            try {
              this.applyAnswer(increment as Json, sent, origin);
            } finally {
              this.streamPartOf = null;
            }
          },
          );
        } finally {
          // a stream that ended without saying how its tasks ended (the connection dropped): the
          // server keeps them running for a while — resumed if it still has them, else failed
          for (const id of origin.taskIds!) this.session.reattach.streamEnded(id);
          if ([...origin.taskIds!].some((id) => this.session.tasks.get(id)?.state === 'running')) {
            await this.session.reattach.reattach(this.session.reattachHost());
          }
        }
        // OnSuccess, OnError, or neither when the user cancelled it
        const outcome = answers.outcome();
        if (outcome === 'cancelled') return 'cancelled';
        if (outcome === 'failed') {
          this.polling.actionFailed(generation, actionId);
          return 'error';
        }
        this.polling.actionSucceeded(generation, actionId);
        return 'ok';
      }
      const request: QueuedRequest = {
        route: this.currentRoute,
        consumedRoute: this.currentConsumedRoute,
        actionId,
        serverSideType: this.resolveActionTarget(actionId) || null,
        initiatorComponentId: this.currentComponentId,
        embeddedChrome: this.embeddedChrome,
        origin: actionOrigin,
        componentState: requestState(),
        appState: this.session.appState,
        parameters: parameters ?? {},
        timeoutMillis: this.actionTimeout[actionId],
      };
      // @Action(offline = QUEUE): the very first attempt already carries the key the queue would
      // send again — if its answer is lost, the retry must not apply the change twice
      queueable = this.actionOffline[actionId] === true && !!this.session.outbox && !this.session.api.local
        ? { request, key: newIdempotencyKey() }
        : null;
      const increment = await this.viaOffline(request, () => this.session.api.runAction({
        ...request,
        idempotent: this.actionIdempotent[actionId],
        idempotencyKey: queueable?.key,
        background,
      }), this.actionOffline[actionId] === true);
      this.applyAnswer(increment as Json, sent);
      // The server answers a handler that threw with an error message (its error boundary), not an
      // HTTP error: that action FAILED, like on the web — its caller (a Kanban move puts the card
      // back) hears false, and no OnSuccess runs.
      // The user did not confirm who they are (a step-up): the action did not run either. A "no" is no
      // failure, so nothing follows it; when every attempt was refused, its OnError does.
      const unconfirmed = unconfirmedStepUpOf(increment);
      if (unconfirmed === 'cancelled') return 'cancelled';
      if (unconfirmed || isErrorAnswer(increment)) {
        // …and its OnError followers run instead (the web's backend-failed-event)
        this.polling.actionFailed(generation, actionId);
        return 'error';
      }
      // OnSuccess triggers (the polling loop) — only if we are still on the screen that dispatched it
      this.polling.actionSucceeded(generation, actionId);
      return 'ok';
    } catch (e) {
      this.polling.actionFailed(generation, actionId);
      // a stale-screen refusal already showed its own notice (with Reload) — not a second toast
      if (silent || isStaleScreenError(e)) devLog('[Mateu] action failed:', actionId, errorText(e));
      else if (queueable && shouldQueue(true, classifyFailure(e, connectivity.isOnline))) {
        // no connection: kept in the UI's send queue, sent with the same key when it is back
        const label = [this.windowTitle, this.actionLabelOf(actionId)].filter(Boolean).join(' · ');
        const offline = this.session.offline;
        if (offline?.active) {
          const kept = await offline.enqueueAction(queueable.request as unknown as Json, queueable.key, label);
          this.session.notify(null, kept ? OUTBOX_TEXTS.queued : OUTBOX_TEXTS.notYours, kept ? 'warning' : 'error');
          if (kept) announce(OUTBOX_TEXTS.queued);
          // queued for later: a flow waiting for it runs no branch
          return 'cancelled';
        }
        const outbox = this.session.outbox!;
        // filed only in the queue of who is signed in NOW: after an in-session sign-in as somebody
        // else the session's queue is still the previous person's
        const currentOwner = () => (this.session.outboxOwner ? this.session.outboxOwner() : ANONYMOUS_OWNER);
        const kept = await outbox.enqueue(queueable.request, queueable.key, label, undefined, currentOwner);
        devLog('[Mateu] action queued:', actionId, kept);
        const notKept = outbox.status === 'damaged'
          ? outboxRecoveryTexts(uiLocale()).notKeptDamaged
          : (await outbox.isOwnedBy(currentOwner)) ? OUTBOX_TEXTS.full : OUTBOX_TEXTS.notYours;
        this.session.notify(null, kept ? OUTBOX_TEXTS.queued : notKept, kept ? 'warning' : 'error');
        if (kept) announce(OUTBOX_TEXTS.queued);
        return kept ? 'cancelled' : 'error';
      } else {
        // in plain words, with a Retry when sending it again could work (the web's mateu-api-caller)
        const failure = classifyFailure(e, connectivity.isOnline);
        devLog('[Mateu] action failed:', actionId, errorText(e));
        this.session.notify(null, failure.message, 'error', failure.retryable
          ? { actions: [{ label: 'Retry', onPress: () => void this.runAction(actionId, parameters) }] }
          : undefined);
      }
      return 'error';
    }
  }

  /**
   * A request through the UI's offline session (src/offline): online the SERVER is asked first,
   * always — its answer passes by the session (it keeps the shell, marks rows changed here,
   * activates on an offline-capable app). When the request cannot reach the server (no connection,
   * no answer in time), a route the offline manifest lists is answered on the device; with the
   * connection known to be down it is answered at once, without waiting for the network to fail.
   */
  private async viaOffline(request: QueuedRequest | import('../offline/offlineSession.ts').OfflineRequest, send: () => Promise<unknown>, queueable = false): Promise<unknown> {
    const offline = this.session.offline;
    if (!offline || this.session.api.local) return send();
    await offline.ready;
    const top = !this.bubbleTo && request.initiatorComponentId === 'ux_main' && request.actionId === '';
    const covered = offline.covers(request);
    if (covered && !connectivity.isOnline) {
      const local = await offline.answer(request, queueable);
      if (local) {
        if (top) void offline.noteScreen(request.route, true);
        return local;
      }
    }
    try {
      const increment = await send();
      if (top) void offline.noteScreen(request.route, false);
      return await offline.observe(request, increment);
    } catch (e) {
      const kind = classifyFailure(e, connectivity.isOnline).kind;
      if (covered && (kind === 'offline' || kind === 'timeout')) {
        const local = await offline.answer(request, queueable);
        if (local) {
          if (top) void offline.noteScreen(request.route, true);
          return local;
        }
      }
      throw e;
    }
  }

  /** Tells the session's activity which action goes out (busy label, background) and announces it. */
  private noteRunStarts(actionId: string, background: boolean): boolean {
    const declared = this.busyActionOf(actionId);
    const action: BusyAction = { ...(declared ?? {}), id: actionId, background: background || declared?.background === true };
    this.session.activity.noteAction(action);
    const said = busyAnnouncement(action);
    if (said) announceLive(said, false);
    return action.background === true;
  }

  /** The label of an action, for the send queue's list (its id when it has none). */
  private actionLabelOf(actionId: string): string {
    const def = this.currentActionDefs.find((a) => a.id === actionId) as unknown as Json | undefined;
    const label = def && typeof def['label'] === 'string' ? def['label'] : '';
    return label || actionId;
  }

  /** Host hook: asked before a discarding action throws away unsaved changes. */
  confirmDiscard: () => Promise<boolean> = async () => true;

  /**
   * Runs a @RestAction/@RestData descriptor: fetch the external endpoint CLIENT-SIDE (url/headers/
   * body interpolated from the live state), then merge the object at resultPath into the form state
   * (so bound fields refresh) and show a success toast; an error shows a failure toast. No server
   * round-trip — the RN analogue of the web's mateu-component.handleRestAction.
   */
  private async handleRestAction(rest: Json, actionId?: string, parameters?: Json): Promise<FlowOutcome> {
    // the call's own parameters (a kanban move's _cardId/_toColumnId and the moved card's item) sit
    // over the state its templates read — the proxied leg merges them the same way on the server
    const ctx = {
      state: { ...this.currentComponentState, ...(parameters ?? {}) },
      data: this.view.data,
      appState: this.session.appState,
      appData: {},
      component: this.view.component,
    };
    const source = (rest['source'] as Json) ?? {};
    // A surface naming its source by `ref` carries only the name: the url, method, headers and body
    // (like `proxy`) are read off the RESOLVED source — the app's catalogue, then the entries the
    // responses named — or a by-ref call would fetch an empty url.
    const target = this.session.sources.resolve(source);
    const resolve = (t: unknown): string => interpolate(str(t), ctx);
    try {
      let json: unknown;
      // SAMPLE mode: a sampled source is neither fetched nor proxied — a read answers with a copy of
      // the sample, a write succeeds with null (nothing persisted, nothing to merge).
      const sampled = this.session.sources.sampledResponse(source, str(target['method']) || 'GET');
      const kind = actionId === '__restdata__' ? 'data' : 'action';
      if (sampled !== undefined) {
        json = sampled;
      } else if (rest['forEachSelectedRow']) {
        // Bulk: the call once per checked row (crud_selected_items), as on the web. A PROXY source
        // loops server-side (one __restfetch__ with _forEachSelectedRow — the secret stays there);
        // a direct one loops here, each call resolved against the state with the row merged in.
        const rows = (this.currentComponentState['crud_selected_items'] as Json[] | undefined) ?? [];
        if (!rows.length) {
          this.session.notify(null, 'You first need to select some rows', 'warning');
          return 'error';
        }
        if (this.session.sources.viaProxy(source)) {
          // the interceptor (offline YAML pages, protocol.md §7) sees one call per row, as the server
          // loops; online it is still ONE __restfetch__ (shared by every row's call)
          const call = restSourceCallOf(source, ctx.state, true, this.session.sources);
          if (call && hasRestSourceInterceptor()) {
            let once: Promise<unknown> | null = null;
            const online = () => (once ??= this.fetchViaProxyNow(kind, actionId ?? '', { _forEachSelectedRow: true }));
            for (const row of rows) json = await throughRestInterceptor({ ...call, state: { ...ctx.state, ...row } }, online);
            json = once ? await once : null;
          } else json = await this.fetchViaProxy(kind, actionId ?? '', { _forEachSelectedRow: true });
        } else {
          // one call per row, counted as ONE wait (the indicator does not restart between rows)
          const endWait = this.session.activity.begin();
          try {
            for (const row of rows) {
              const rowCtx = { ...ctx, state: { ...ctx.state, ...row } };
              const url = this.session.sources.absolute(interpolateUrl(str(target['url']), rowCtx));
              const method = (str(target['method']) || 'GET').toUpperCase();
              const headers: Record<string, string> = {};
              for (const [k, v] of Object.entries((target['headers'] as Json) ?? {})) headers[k] = interpolate(str(v), rowCtx);
              Object.assign(headers, await externalAuthHeaders({ url, method }));
              const init: RequestInit = { method, headers };
              if (method !== 'GET' && method !== 'HEAD' && target['body']) init.body = bodyOf(target, headers, rowCtx);
              await throughRestInterceptor(restSourceCallOf(source, rowCtx.state, false, this.session.sources, url), async () => {
                const res = await fetch(url, init);
                if (!res.ok) throw await serviceFailureOf(res);
                return null;
              });
            }
          } finally {
            endWait();
          }
          json = null;
        }
      } else if (this.session.sources.viaProxy(source)) {
        // Proxy mode: route through the Mateu server (no CORS, secrets injected server-side) via
        // the reserved __restfetch__ action. The __restdata__ (screen-load) id resolves the class
        // @RestData source; any other id is a @RestAction method — hence the source kind.
        json = await this.fetchViaProxy(kind, actionId ?? '', { ...(parameters ?? {}) }, restSourceCallOf(source, ctx.state, true, this.session.sources));
      } else {
        const url = this.session.sources.absolute(interpolateUrl(str(target['url']), ctx));
        const method = (str(target['method']) || 'GET').toUpperCase();
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries((target['headers'] as Json) ?? {})) headers[k] = resolve(v);
        // A registered client-side auth provider supplies dynamic headers (merged last, so it wins).
        Object.assign(headers, await externalAuthHeaders({ url, method }));
        const init: RequestInit = { method, headers };
        if (method !== 'GET' && method !== 'HEAD' && target['body']) init.body = bodyOf(target, headers, ctx);
        // counted by the "waiting for the server" indicator until the body is read
        json = await throughRestInterceptor(restSourceCallOf(source, ctx.state, false, this.session.sources, url), () => this.session.activity.track(async () => {
          const res = await fetch(url, init);
          if (!res.ok) throw await serviceFailureOf(res);
          // a 204 (a DELETE) is a success with nothing to merge, never a parse error
          return jsonBodyOf(res);
        }));
      }
      // resultPath: a string (possibly empty = whole response) merges into the state; null/absent
      // (a @RestAction fire-and-toast) merges nothing.
      const resultPath = rest['resultPath'];
      if (typeof resultPath === 'string') {
        const merged = getByPath(json, resultPath);
        if (merged && typeof merged === 'object') {
          Object.assign(this.currentComponentState, merged as Json);
          this.publish({
            ...this.view,
            state: { ...this.currentComponentState },
            loading: false,
            version: this.view.version + 1,
          });
        }
      }
      // after the result merged into the state, the call's parameters still over it
      const after = { ...ctx, state: { ...this.currentComponentState, ...(parameters ?? {}) } };
      const message = interpolate(str(rest['successMessage']), after);
      if (message) this.session.notify(null, message, 'info', { duration: 3000 });
      // successRoute: where a 2xx lands, interpolated against the state the result merged into
      // (the web's rule)
      const successRoute = interpolate(str(rest['successRoute']), after);
      if (successRoute && !successRoute.includes('${')) this.handleCommand({ type: 'NavigateTo', data: successRoute });
      return 'ok';
    } catch (e) {
      // a step-up: after a "no" there is nothing to say; when every attempt was refused it failed
      if (e instanceof UnconfirmedStepUpError) {
        if (e.why === 'failed') this.session.notify(null, 'Request failed', 'error');
        return e.why === 'cancelled' ? 'cancelled' : 'error';
      }
      // a validation answer naming the form's fields marks them, like a client-side validation
      if (actionId !== '__restdata__' && e instanceof ExternalServiceError && this.showServiceFieldErrors(e.fieldErrors)) return 'error';
      // a screen-load fetch (@RestData) fails like a load: logged; a pressed action says so
      if (actionId === '__restdata__') devLog('[Mateu] rest data failed:', errorText(e));
      else this.session.notify(null, describeFailure(e, connectivity.isOnline), 'error');
      return 'error';
    }
  }

  /**
   * Proxy-mode external fetch: route a DECLARED REST source through the Mateu server via the
   * reserved __restfetch__ action (the server resolves the source, injects ${secret.X} and fetches
   * server-side — no CORS, secrets off the client). Returns the raw JSON the server fetched
   * (appData._restfetch); a failure THROWS — the transport's, or the endpoint's the server reports
   * in appData._restfetchError (the web's handleProxyResult). It used to answer {} instead, so a
   * write that failed still showed its success message ("Deleted" while nothing was deleted).
   * Shared by the options/rows/action/data proxy paths (all of which catch).
   */
  async fetchViaProxy(sourceKind: string, sourceId: string, extra: Json = {}, call: RestSourceCall | null = null): Promise<unknown> {
    // a named source may be answered on the device (offline YAML pages, protocol.md §7)
    return throughRestInterceptor(call, () => this.fetchViaProxyNow(sourceKind, sourceId, extra));
  }

  private async fetchViaProxyNow(sourceKind: string, sourceId: string, extra: Json): Promise<unknown> {
    const increment = (await this.session.api.runAction({
      route: this.currentRoute,
      consumedRoute: this.currentConsumedRoute,
      actionId: '__restfetch__',
      serverSideType: this.currentServerSideType || null,
      initiatorComponentId: this.currentComponentId,
      embeddedChrome: this.embeddedChrome,
      componentState: this.actionState(),
      appState: this.session.appState,
      parameters: { _sourceKind: sourceKind, _sourceId: sourceId, ...extra },
    })) as Json;
    // its source asked for a step-up nobody confirmed: the write was not made
    const unconfirmed = unconfirmedStepUpOf(increment);
    if (unconfirmed && sourceKind === 'action') throw new UnconfirmedStepUpError(unconfirmed);
    const appData = (increment?.['appData'] as Json) ?? {};
    const failure = appData['_restfetchError'] as Json | undefined;
    if (failure) {
      // what the SERVICE answered (its 401 is not this session's), with the detail the server passed on
      const detail = typeof failure['detail'] === 'string' ? failure['detail'] : undefined;
      const fields = textEntriesOf(failure['fieldErrors']);
      if (typeof failure['status'] === 'number' && failure['status'] > 0) throw new ExternalServiceError(failure['status'], detail, fields);
      // no answer from the service at all (unreachable): the web's text, "Request failed" — never
      // the generic "Something went wrong", which reads like Mateu's own failure
      throw new ExternalServiceError(0, detail ?? 'Request failed', fields);
    }
    return appData['_restfetch'] ?? {};
  }

  // ── field state ─────────────────────────────────────────────────────────────────────

  putState(fieldId: string, value: unknown): void {
    const changed = !sameValue(this.currentComponentState[fieldId], value);
    this.currentComponentState[fieldId] = value;
    // what the server said of it is about the value it had
    if (changed && this.refusedFields.delete(fieldId)) delete this.fieldErrors[fieldId];
    this.userWroteSinceRender = true;
    this.editedKeys.add(fieldId);
    this.markUserEdit();
    // Rules react to edits (observed fields, conditional visibility/disabling); without a rule change
    // the tree still re-renders against the edited state — a `${state.x}` title, label or button
    // label follows what is typed (it was evaluated once). Same version: nothing is remounted.
    if (!this.applyRulesAndRepublish()) this.publish({ ...this.view, state: { ...this.currentComponentState } });
    // OnValueChange: the edited field's triggers run their actions (Total recomputes, the City
    // options follow the Country) — like every trigger, silent on failure and never held back
    if (changed) {
      for (const actionId of valueChangeActionsOf(this.valueChanges, fieldId, (c) => this.evalValidationCondition(c))) {
        void this.runAction(actionId, undefined, true, false, { kind: 'trigger', fieldId });
      }
    }
    // @AutoSave: fire the configured action once the user has been idle for the debounce window.
    if (this.autoSave) {
      if (this.autoSaveTimer) clearTimeout(this.autoSaveTimer);
      this.autoSaveTimer = setTimeout(() => void this.runAction(this.autoSave!.actionId, undefined, true), this.autoSave.debounceMillis);
    }
  }

  markUserEdit(): void {
    if (this.trackDirty) this.setDirty(true);
    // an island taking part in its host's save: what is typed in it is the PAGE's unsaved change
    else if (this.hostView && this.hostSaveKey()) this.hostView.markUnsaved();
  }

  private setDirty(value: boolean, explicit = false): void {
    // the session knows every view with unsaved changes: a navigation away asks about ALL of them
    this.session.noteDirty(this, value && (this.trackDirty || explicit));
    if (this.dirty === value) return;
    this.dirty = value;
    this.onDirtyChanged(value);
  }

  // ── action bubbling / validation ────────────────────────────────────────────────────

  private captureComponentContext(sscNode: Json): void {
    // a listing's declared default page size (CrudlDto.pageSize): what its first search asks for
    this.declaredPageSize = declaredPageSizeIn(sscNode);
    const flags = actionFlagsOf(sscNode['actions']);
    this.currentComponentActions = flags.ids;
    this.currentActionDefs = asArray(sscNode['actions']) as ShellAction[];
    // @Action(shortcut): the screen's keys, in the session's registry while this view shows them
    this.offShortcuts?.();
    this.offShortcuts = this.session.keyShortcuts?.register(...actionShortcutsOf(sscNode['actions'])
      .map(({ actionId, shortcut }) => ({ shortcut, scope: 'screen' as const, actionId, label: actionIdInWords(actionId), run: () => void this.runAction(actionId, undefined, false, false, { kind: 'shortcut' }) })));
    this.actionValidationRequired = flags.validationRequired;
    this.actionRowsSelectedRequired = flags.rowsSelectedRequired;
    this.actionConfirmation = flags.confirmation;
    this.actionSse = { ...this.inheritedSse, ...flags.sse };
    this.actionBubble = flags.bubble;
    this.actionRestData = flags.restData;
    this.actionTimeout = flags.timeoutMillis;
    this.actionIdempotent = flags.idempotent;
    this.actionJs = flags.js;
    this.actionOffline = flags.offline;
    this.actionFieldsToValidate = flags.fieldsToValidate;
    this.actionCustomEvent = flags.customEvent;
    this.actionBusy = flags.busy;
    this.currentValidations = asArray(sscNode['validations']);
    this.currentRowGrids = rowGridsOf(sscNode);
    this.currentRules = asArray(sscNode['rules']);
    this.fieldAttributes = {};

    const orchestrator = orchestratorOf(sscNode);
    if (orchestrator) {
      this.orchestratorServerSideType = orchestrator.serverSideType;
      this.orchestratorComponentRoute = orchestrator.componentRoute;
    }

    // A freshly-(re)loaded component starts clean; the wire flag says whether to track edits.
    this.trackDirty = sscNode['confirmOnNavigationIfDirty'] === true;
    this.setDirty(false);

    // @Emits: the logical name stamped as __source on events this component dispatches.
    this.emitsName = str(sscNode['emitsName']) || str(sscNode['serverSideType']);

    // Triggers: @SubscribeTo / OnCustomEvent → the session event bus (COMPONENT scope filters by
    // the emitter's __source); @AutoSave → debounced save on every edit.
    const plan = triggerPlanOf(sscNode['triggers']);
    this.autoSave = plan.autoSave;
    this.valueChanges = plan.valueChanges;
    this.session.unsubscribeAll(this);
    for (const sub of plan.subscriptions) {
      this.session.subscribe(this, sub.eventName, (payload) => {
        const params = subscriptionParameters(sub, payload);
        if (!params) return false; // a COMPONENT-scoped subscription that listens to another emitter
        void this.runAction(sub.actionId, params, true, false, { kind: 'event' });
        return true;
      });
    }
  }

  // ── client-side rules (RuleMapper wire: filter → action on fields/state) ─────────────

  /** Evaluates the component's rules against the live state. Returns true when something the
   *  renderers read (state values / field attributes) changed and a re-render is due. */
  applyRules(): boolean {
    if (this.currentRules.length === 0) return false;
    const ctx = {
      state: this.currentComponentState,
      data: this.view.data,
      appState: this.session.appState,
      appData: {},
      component: this.view.component,
    };
    return applyClientRules(this.currentRules, ctx, this.currentComponentState, this.fieldAttributes, (actionId) => {
      void this.runAction(actionId, undefined, true);
    });
  }

  private applyRulesAndRepublish(): boolean {
    if (this.applyRules()) {
      this.publish({ ...this.view, state: { ...this.currentComponentState }, version: this.view.version + 1 });
      return true;
    }
    return false;
  }

  private ownsAction(actionId: string): boolean {
    return ownsAction(this.currentComponentActions, actionId);
  }

  /** Whether the view on show advertises `actionId` (what the web's mateu-component claims). */
  advertises(actionId: string): boolean {
    return this.ownsAction(actionId);
  }

  /** Whether a pressed button's action goes anywhere (see buttonActionClaimed): an id nobody
   *  claims is inert, as on the web, instead of a request the server refuses with 403. */
  claimsButtonAction(actionId: string): boolean {
    return buttonActionClaimed({
      actionId,
      owned: this.currentComponentActions,
      currentServerSideType: this.currentServerSideType,
      target: this.resolveActionTarget(actionId),
      clientRunnable: isClientRunnable(resolveAction(actionId, this.currentActionDefs, this.session.actionCatalogue.get())),
    });
  }

  /**
   * The request this view would send for `actionId`, without sending it: what a collection keeps so
   * its `search` can be asked again for another page from the record it opened (core/collectionPages.ts).
   */
  requestShapeOf(actionId: string): { route: string; consumedRoute: string; serverSideType: string; initiatorComponentId: string; componentState: Json } {
    return {
      route: this.currentRoute,
      consumedRoute: this.currentConsumedRoute,
      serverSideType: this.resolveActionTarget(actionId) || '',
      initiatorComponentId: this.currentComponentId,
      componentState: this.actionState(),
    };
  }

  private resolveActionTarget(actionId: string): string {
    // Unowned action on an inner view (e.g. "edit" on a crud detail): bubble to the crud
    // orchestrator, else to the sst the view was navigated with.
    return actionTargetOf({
      bubbles: !this.ownsAction(actionId) || this.actionBubble[actionId] === true,
      currentServerSideType: this.currentServerSideType,
      currentRoute: this.currentRoute,
      orchestratorServerSideType: this.orchestratorServerSideType,
      orchestratorComponentRoute: this.orchestratorComponentRoute,
      navigationServerSideType: this.navigationServerSideType,
    });
  }

  /**
   * A service refused a write naming fields (its problem+json), or a server message does
   * (`Message.invalid`): each lands on the form field it names (exact id, else ignoring case, else
   * dots as `a-b`), the focus goes to the first, and the toast lists them with their labels. A field
   * the form does not have is listed by its name. Each lasts until its field is edited, all of them
   * until the form is sent again. False when there is nothing to show or no form to say it in.
   */
  showServiceFieldErrors(fieldErrors: Record<string, string> | undefined, said: { title?: string; text?: string } = {}): boolean {
    if (!fieldErrors || Object.keys(fieldErrors).length === 0) return false;
    const labels = this.fieldLabels();
    const ids = Object.keys(labels).concat(Object.keys(this.fieldAttributes ?? {}), Object.keys(this.currentComponentState));
    const errors: Record<string, string> = {};
    const lines: string[] = [];
    for (const [name, message] of Object.entries(fieldErrors)) {
      const target = fieldErrorTarget(name, ids);
      if (target) errors[target] = message;
      lines.push(`• ${target ? labels[target] ?? target : name}: ${message}`);
    }
    const summary = [...(said.text ? [said.text] : []), ...lines].join('\n');
    const title = said.title || INVALID_TITLE;
    this.session.notify(title, summary, 'warning', { key: this.invalidKey });
    if (Object.keys(errors).length === 0) return true;
    this.fieldErrors = { ...this.fieldErrors, ...errors };
    this.refusedFields = new Set(Object.keys(errors));
    this.requestFocus(Object.keys(errors)[0] ?? null);
    this.publish({ ...this.view, state: { ...this.currentComponentState }, version: this.view.version + 1 });
    announce(`${title}. ${summary}`);
    return true;
  }

  /** The fields the server refused, whose messages go when edited or when the form is sent again. */
  private refusedFields = new Set<string>();

  private forgetRefusals(): void {
    if (this.refusedFields.size) {
      this.fieldErrors = Object.fromEntries(Object.entries(this.fieldErrors).filter(([id]) => !this.refusedFields.has(id)));
      this.refusedFields.clear();
      this.publish({ ...this.view, state: { ...this.currentComponentState } });
    }
    this.bubbleTo?.forgetRefusals();
  }

  /** The labels of the form's fields, by id: the whole tree, metadata included. */
  private fieldLabels(): Record<string, string> {
    const labels: Record<string, string> = {};
    const seen = new Set<object>();
    const visit = (node: unknown) => {
      if (!node || typeof node !== 'object' || seen.has(node)) return;
      seen.add(node);
      const o = node as Json;
      if (o['type'] === 'FormField' && typeof o['fieldId'] === 'string') labels[o['fieldId']] ??= str(o['label']) || o['fieldId'];
      for (const value of Object.values(o)) visit(value);
    };
    visit(this.view.component);
    return labels;
  }

  /** A message's `fieldErrors`, said by the form of this view or of the one it acts for. False when
   *  neither has a form: then it is a toast like any other. */
  private saidByTheForm(msg: Json): boolean {
    const errors = msg['fieldErrors'] as Record<string, string> | undefined;
    if (!errors || Object.keys(errors).length === 0) return false;
    if (Object.keys(this.fieldLabels()).length === 0) return this.bubbleTo?.saidByTheForm(msg) ?? false;
    // the server's own text is only worth saying when it is not the list of the fields' messages
    const text = str(msg['text']);
    return this.showServiceFieldErrors(errors, {
      title: str(msg['title']) || undefined,
      text: text && text !== Object.values(errors).join('\n') ? text : undefined,
    });
  }

  /** This view's one validation notice: said again it replaces itself, put right it is withdrawn;
   *  other views' (another process, another panel) stay. */
  private readonly invalidKey = `validation:${++invalidKeys}`;

  private notifyInvalid(summary: string): void {
    this.session.notify(INVALID_TITLE, summary, 'warning', { key: this.invalidKey });
  }

  /** What was refused has been put right: here, and in the view this one's actions go up to. */
  private withdrawInvalid(): void {
    this.session.withdrawNotice(this.invalidKey);
    this.bubbleTo?.withdrawInvalid();
  }

  private collectFieldErrors(): Record<string, string> {
    const rows = Object.fromEntries(Object.entries(this.collectRowErrors()).map(([fieldId, e]) => [fieldId, e.texts.join('\n')]));
    return {
      // a field a client-side rule makes required (SetDataValue <field>.required) is checked too
      ...ruleRequiredErrorsOf(this.fieldAttributes, this.currentComponentState),
      ...fieldErrorsOf(this.currentValidations, (condition) => this.evalValidationCondition(condition)),
      // the broken cells of the grids edited in their rows (gridRows.ts)
      ...rows,
    };
  }

  /** The broken cells of each grid edited in its rows, the conditions read with the row as `state`. */
  private collectRowErrors(): Record<string, RowErrors> {
    const found: Record<string, RowErrors> = {};
    for (const grid of this.currentRowGrids) {
      const errors = rowErrors(this.currentComponentState[grid.fieldId], rowValidationsOf(grid), rowColumnsOf(grid),
        (condition, row) => evaluateExpression(condition, { state: row, data: this.view.data, appState: this.session.appState }));
      if (errors.texts.length > 0) found[grid.fieldId] = errors;
    }
    return found;
  }

  private evalValidationCondition(condition: string): boolean {
    try {
      return Boolean(
        evaluateExpression(condition, {
          state: this.currentComponentState,
          data: this.view.data,
          appState: this.session.appState,
        }),
      );
    } catch {
      // legacy regex matcher as the safety net for syntax the parser doesn't cover
      return evalCondition(condition, this.currentComponentState);
    }
  }

  // ── increment application ───────────────────────────────────────────────────────────

  private screenKey(): string {
    return `${this.currentServerSideType}|${this.currentConsumedRoute}|${this.currentRoute}`;
  }

  /** The answer of an action: what the user typed while it was on its way stays, and so does the focus. */
  private applyAnswer(increment: Json, sent: SentState | null, origin?: IncrementOrigin): void {
    const version = this.view.version;
    const typingIn = sent?.screen === this.screenKey() && !this.focusRequest
      ? Object.keys(this.fieldFocused).find((fieldId) => this.fieldFocused[fieldId]()) : undefined;
    if (typingIn) this.focusRequest = typingIn;
    this.answering = sent;
    this.typedSince = false;
    try {
      this.applyIncrement(increment, origin);
    } finally {
      this.answering = null;
      this.typedSince = false;
      if (typingIn && this.view.version === version && this.focusRequest === typingIn) this.focusRequest = null;
    }
  }

  /** The state an answer brings, without what it only says back of its request while the user went on typing. */
  private saidBy(state: Json): Json {
    const newer = echoed(state, this.answering, this.screenKey(), this.currentComponentState, this.editedKeys);
    this.typedSince ||= newer.length > 0;
    for (const key of Object.keys(state)) {
      if (!newer.includes(key) && !sameText(state[key], this.currentComponentState[key])) this.editedKeys.delete(key);
    }
    return newer.length ? Object.fromEntries(Object.entries(state).filter(([key]) => !newer.includes(key))) : state;
  }

  applyIncrement(increment: Json, origin?: IncrementOrigin): void {
    // first: the components about to render may fetch from the sources they name
    this.session.sources.addReferenced(increment['restSources']);
    // an answer that opens an overlay names the OVERLAY's content (a crud drawer's record): the
    // window under it keeps its title
    const opensOverlay = asArray(increment['fragments']).some(
      (f) => floatingIntentOf(str(f['action']) || 'Replace', f['component'] as Json | null, !!this.view.component) === 'overlay',
    );
    this.titleComing = windowTitleIn(increment['commands']);
    for (const fragment of asArray(increment['fragments'])) this.applyFragment(fragment);
    this.titleComing = '';

    for (const msg of asArray(increment['messages'])) {
      // a message that names fields belongs to the form that asked: each says it in its place
      if (this.saidByTheForm(msg)) continue;
      const toast = toastOf(msg);
      if (!toast) continue;
      // The message's actions (an Undo among them) run on THIS controller — the initiator whose
      // action produced the message; a route navigates.
      const actions = toast.actions.map((a) => ({ label: a.label, style: a.style, onPress: () => this.runToastAction(a) }));
      const undo = toast.undo;
      this.session.notify(toast.title, toast.text, toast.variant, {
        duration: toast.duration,
        undo: undo ? { label: undo.label, onPress: () => void this.runAction(undo.actionId, undo.parameters) } : undefined,
        actions,
        sticky: toast.persistence === 'sticky' ? true : undefined,
        // the server's own refusal of what was filled in: withdrawn like ours once it is put right
        key: toast.key ?? (toast.title === INVALID_TITLE ? this.invalidKey : null),
      });
      // an inbox message is also an entry of this session's inbox (deduplicated by its key)
      if (toast.persistence === 'inbox') {
        this.session.inbox.addSession({
          id: toast.key ?? `message-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          title: toast.title || toast.text,
          text: toast.title ? toast.text : null,
          unread: true,
          variant: toast.variant,
          actions: toast.actions,
          local: true,
          run: (a) => this.runToastAction(a as ToastAction),
        });
      }
    }

    for (const cmd of asArray(increment['commands'])) {
      if (opensOverlay && str(cmd['type']) === 'SetWindowTitle') continue;
      this.handleCommand(cmd, origin);
    }

    // Action-returned banners (PageBanner/PageBanners): bare returns replace, .append accumulates.
    const banners = asArray(increment['banners']) as PageBanner[];
    if (banners.length > 0) {
      this.actionBanners = increment['appendBanners'] === true ? [...this.actionBanners, ...banners] : banners;
      this.publish({ ...this.view, version: this.view.version + 1 });
    }

    // app state / app data an answer carries: `${appState.x}` / `${appData.x}` on screen follow it
    const newAppState = increment['appState'];
    const newAppData = increment['appData'];
    let appChanged = false;
    if (newAppState && typeof newAppState === 'object' && Object.keys(newAppState).length) {
      Object.assign(this.session.appState, newAppState);
      appChanged = true;
    }
    if (newAppData && typeof newAppData === 'object') {
      const visible = Object.fromEntries(Object.entries(newAppData as Json).filter(([k]) => !k.startsWith('_')));
      if (Object.keys(visible).length) {
        Object.assign(this.session.appData, visible);
        appChanged = true;
      }
    }
    if (appChanged && this.view.component) this.publish({ ...this.view });
  }

  private applyFragment(fragment: Json): void {
    const targetId = str(fragment['targetComponentId']);
    const action = str(fragment['action']) || 'Replace';
    // a null child or non-list children anywhere in the tree are made safe once, here (core/wireTree)
    const component = saneWireTree(fragment['component']) as Json | null;
    const state = (fragment['state'] as Json) ?? null;
    const data = fragment['data'];

    // Overlay fragments (action Add + Drawer/Dialog) stack over the page. The opener context
    // lets a ClientSide overlay content dispatch its actions against THIS view's component.
    const floating = floatingIntentOf(action, component, !!this.view.component);
    if (floating === 'toast') {
      const toast = notificationToastOf((component!['metadata'] as Json) ?? {});
      this.session.notify(toast.title, toast.text, toast.variant, { duration: toast.duration });
      return;
    }
    if (floating === 'overlay') {
      this.session.openOverlay(component, state, data, {
        route: this.currentRoute,
        consumedRoute: this.currentConsumedRoute,
        // an overlay re-sent from inside an overlay (a drawer's «Save and next») keeps the ORIGINAL
        // opener as the place its unowned actions bubble to
        serverSideType: this.openerServerSideType || this.currentServerSideType,
        session: this.session,
        controller: this,
      });
      return;
    }

    // A component aimed at a container this view holds (a list field's row editor) is drawn there;
    // a state aimed at it (the editor's Next / Prev: another row) is the container's content's state.
    const container = targetId ? this.containerHandlers[targetId] : undefined;
    if (container && (component || state)) {
      container(component, state, data);
      return;
    }

    // A state update aimed at an open overlay (a LongTask's progress dialog) belongs to it.
    if (!component && state && typeof state === 'object' && targetId && this.session.updateOverlayState(targetId, state)) {
      return;
    }

    if (!component) {
      // Data-only fragment — push to a registered data handler (e.g. Crud search results).
      if (data !== null && data !== undefined) {
        // Field-scoped first: lookup responses are keyed by fieldId and must not hit the crud fallback.
        if (typeof data === 'object' && !Array.isArray(data)) {
          let consumed = false;
          for (const key of Object.keys(data as Json)) {
            const fieldHandler = this.fieldDataHandlers[key];
            if (fieldHandler) {
              fieldHandler((data as Json)[key]);
              consumed = true;
            }
          }
          if (consumed) return;
        }
        const handler = this.dataHandlers[targetId || 'ux_main'] ?? this.dataHandlers['crud'];
        if (handler) handler(data);
        else if (typeof data === 'object' && !Array.isArray(data)) {
          // data for the view itself: `${data.lastUpdate}` reads it (it was dropped)
          const merged = { ...((this.view.data && typeof this.view.data === 'object' && !Array.isArray(this.view.data)) ? this.view.data as Json : {}), ...(data as Json) };
          this.publish({ ...this.view, data: merged, loading: false });
        }
        return;
      }
      if (!state || typeof state !== 'object') return;
      // State-only navigation fragment from a CRUD orchestrator (view/new/save).
      if ('_route' in state && '_componentRoute' in state) {
        const stateComp = str(state['_componentRoute']);
        const base = stateComp || this.currentConsumedRoute;
        const routeSuffix = str(state['_route']);
        const move = mediatorMove(routeSuffix, this.currentInnerRoute, !!this.detailOpener);
        if (move === 'stay') {
          // Same inner route (the listing answers to "" and "list"): stay put — a RunAction command
          // in the same increment refreshes the data. A value the answer changed (a row the server
          // added to a grid edited in its rows) is drawn.
          const said = this.saidBy(state);
          const changed = Object.keys(said).some((k) => !k.startsWith('_')
            && JSON.stringify(this.currentComponentState[k]) !== JSON.stringify(said[k]));
          Object.assign(this.currentComponentState, said);
          if (changed && this.view.component) {
            this.publish({ ...this.view, state: { ...this.currentComponentState }, loading: false, version: this.view.version + 1 });
          }
          return;
        }
        if (move === 'backToList' && this.stackNavigator) {
          // A record screen sent to the list (Back to list, Cancel, a delete from the record): back
          // to the listing it was opened from, not a second listing stacked on top of it.
          this.stackNavigator({ label: '', route: base, consumedRoute: base, serverSideType: this.navigationServerSideType || this.currentServerSideType }, false);
          return;
        }
        const fullRoute = base + routeSuffix;
        const sst =
          this.orchestratorServerSideType && this.orchestratorComponentRoute === stateComp
            ? this.orchestratorServerSideType
            : this.navigationServerSideType || this.currentServerSideType;
        if (this.detailOpener && move === 'detail') {
          const target = { label: detailLabel(routeSuffix), route: fullRoute, consumedRoute: base, serverSideType: sst };
          // a saved create/edit form gives its place to the record (Back must not return to it)
          if (this.stackNavigator) this.stackNavigator(target, isFormRoute(this.currentRoute) && !isFormRoute(fullRoute));
          else this.detailOpener(target);
        } else {
          this.currentInnerRoute = trimSlashes(routeSuffix);
          void this.navigate(fullRoute, base, sst);
        }
        return;
      }
      // State-only update with NO navigation route: merge + re-render (a @Toolbar method that
      // mutated its model).
      if (Object.keys(state).length > 0) {
        const said = this.saidBy(state);
        Object.assign(this.currentComponentState, said);
        this.publish({
          ...this.view,
          state: { ...this.view.state, ...said },
          loading: false,
          version: this.view.version + 1,
        });
      }
      return;
    }

    // A content fragment carrying the mediator's `_route` seeds the inner route baseline.
    if (state && typeof state === 'object' && '_route' in state) {
      this.currentInnerRoute = trimSlashes(str(state['_route']));
    }

    this.renderComponentFragment(component, state ?? {}, data);
  }

  /** Mounts an inline ServerSide node (embedded island / overlay content) into this view. */
  /** The opener's type of an overlay's content (see mountServerSide). */
  private openerServerSideType = '';

  mountServerSide(component: unknown): void {
    const node = component as Json;
    // an overlay's content was seeded with its OPENER's type: what the content does not own (a crud
    // drawer's Save, owned by the crud, not by the entity form inside) bubbles to the opener — sent
    // as the entity form's type it answered 403
    const opener = this.currentServerSideType;
    this.currentRoute = str(node['route']) || this.currentRoute;
    this.currentServerSideType = str(node['serverSideType']) || this.currentServerSideType;
    this.navigationServerSideType = opener || this.currentServerSideType;
    if (opener) this.openerServerSideType = opener;
    this.freshScreen = true;
    // its own data travels on the node (ServerSideComponentDto.data): a lookup's labels, a listing's
    // first page — dropped, a lookup inside an island showed its raw id instead of the label
    this.renderComponentFragment(node, (node['initialData'] as Json) ?? {}, node['data'] ?? null);
  }

  /** Renders a component fragment: ServerSide wrappers unwrap here (mediator App → follow-up
   *  navigation; inline children → captured + rendered; no children → background load). */
  private renderComponentFragment(component: Json, state: Json, data: unknown): void {
    // A bare App shell answering a MENU navigation (route resolved through the app class):
    // don't render the chrome — follow its home route to the actual content.
    const meta = (component['metadata'] as Json) ?? {};
    // The app shell carries the REST source catalogue (AppDto.restSources); register it so a surface
    // that references a source by `ref` can resolve it — before the home-route hop below returns.
    if (meta['type'] === 'App' && meta['restSources'] !== undefined) this.session.sources.register(meta['restSources']);
    if (meta['type'] === 'App' && meta['actionCatalogue'] !== undefined) this.session.actionCatalogue.register(meta['actionCatalogue']);
    // the app's locale (AppDto.locale — the server's Translator) writes its amounts of money
    if (meta['type'] === 'App' && typeof meta['locale'] === 'string') setAppLocale(meta['locale']);
    // Sample mode is only ever switched ON by the app (the server opted in with mateu.sources.mock).
    if (meta['type'] === 'App' && meta['mockSources'] === true) this.session.sources.setSampleMode(true);
    if (component['type'] !== 'ServerSide' && meta['type'] === 'App') {
      const { route: homeRoute, consumedRoute: homeConsumed, serverSideType: homeSst } = appHomeOf(meta);
      const same = homeRoute === this.currentRoute && homeSst === this.currentServerSideType;
      if ((homeRoute || homeSst) && !same && this.appShellHops < 2) {
        this.appShellHops++;
        // the app's own @Fab buttons float over its screens (they belong to the app class, so they
        // run against it): an app opened inside another shell kept its content and lost them
        const fabs = asArray(meta['fabs']);
        // …and so do its context selectors, header actions and bell, when it is embedded in a page
        this.appExtras = embeddedAppExtrasOf(meta) ?? this.appExtras;
        this.nestedApp = nestedAppChromeOf(meta);
        this.appFabs = fabs.length
          ? { fabs, route: homeRoute, consumedRoute: homeConsumed, serverSideType: str(meta['serverSideType']) }
          : null;
        void this.navigate(homeRoute, homeConsumed, homeSst);
        return;
      }
    }
    this.appShellHops = 0;
    if (component['type'] === 'ServerSide') {
      const id = str(component['id']);
      const route = str(component['route']);
      const sst = str(component['serverSideType']);
      const children = asArray(component['children']);

      if (children.length > 0) {
        const first = children[0] as Json;
        const firstMeta = (first['metadata'] as Json) ?? {};
        const firstIsApp = first['type'] === 'ClientSide' && firstMeta['type'] === 'App';
        if (firstMeta['type'] === 'App' && firstMeta['restSources'] !== undefined) this.session.sources.register(firstMeta['restSources']);
        if (firstMeta['type'] === 'App' && firstMeta['actionCatalogue'] !== undefined) this.session.actionCatalogue.register(firstMeta['actionCatalogue']);
        if (firstMeta['type'] === 'App' && firstMeta['mockSources'] === true) this.session.sources.setSampleMode(true);
        if (firstIsApp) {
          // Crud MEDIATOR shell: don't render the App chrome — navigate to its home route.
          // What the mediator says of its actions holds for the view it hands over to: an embedded
          // editable view advertises its LongTask (`sse`) on the mediator, and the view's own answer
          // may not repeat it — the scan then went as a plain request and its progress never moved.
          this.inheritedSse = actionFlagsOf(component['actions']).sse;
          const { route: homeRoute, consumedRoute: homeConsumed, serverSideType: homeSst } = appHomeOf(firstMeta);
          // …and so does what the host seeded it with (an island's `stayId`): the web's inner view
          // sends it on its first load and on every reload of the mediator's own routes
          this.mediatorSeed = serverSideState(component, state);
          this.mediatorConsumed = homeConsumed ?? '';
          if (str(firstMeta['layout']) === 'SPLIT' && homeConsumed) this.session.splitLists.set(homeConsumed, { serverSideType: homeSst, seen: false });
          // a deep link to one of its records (`/sideways/s03`): the mediator answers with the inner
          // route in its state, and its home is that route under its own (the web's chooseRoute)
          const inner = innerRouteOf(this.mediatorSeed, homeRoute, homeConsumed);
          if (inner) void this.navigate(inner, homeConsumed, homeSst);
          else if (homeRoute || homeSst) void this.navigate(homeRoute, homeConsumed, homeSst);
          return;
        }
        if (id) this.currentComponentId = id;
        if (sst) this.currentServerSideType = sst;
        this.captureComponentContext(component);
        // initialData overlaid with the FRAGMENT state — a reflected view's field values travel in
        // UIFragmentDto.state, and reading initialData alone rendered those fields empty (RN-02).
        const answered = serverSideState(component, state);
        const said = this.saidBy(answered);
        const typed = Object.keys(answered).filter((key) => !(key in said));
        this.currentComponentState = { ...said, ...Object.fromEntries(typed.map((key) => [key, this.currentComponentState[key]])) };
        if (typed.length) this.markUserEdit();
        this.fieldErrors = {};
        const envelope = {
          pageType: str(component['pageType']) || undefined,
          pageWidth: str(component['pageWidth']) || undefined,
          // a crud's record (view / editor / new) and an editable view's model answer for the
          // orchestrator the load was addressed to: another class than the one asked for, below
          // the orchestrator's route
          viaMediator: !!this.navigationServerSideType && !!sst && sst !== this.navigationServerSideType
            && this.currentConsumedRoute !== '',
        };
        // a page with nothing naming it (a Dashboard) is titled as its window (core/composedPage.ts)
        const drawn = children.length === 1 ? children[0] : { children };
        const root = this.windowless ? drawn : composedPage(component, drawn, this.titleComing || this.windowTitle);
        // another step or screen: what the last one refused is over
        this.withdrawInvalid();
        this.view = { ...this.view, component: root, data, envelope };
        this.applyRules(); // initial pass: conditional visibility/disabling on first render
        this.publish({
          envelope,
          component: root,
          state: { ...this.currentComponentState },
          data,
          loading: false,
          error: null,
          version: this.view.version + 1,
        });
        const triggers = asArray(component['triggers']);
        // a snapshot only PAINTS: its OnLoads (a listing's search…) run with the fresh answer
        if (this.applyingSnapshot) return;
        const fresh = this.freshScreen;
        this.freshScreen = false;
        // timed OnLoad/OnSuccess: armed on a NEW screen only — a same-screen re-render (what a
        // refresh answers) must not re-arm the OnLoads, or every round would add another loop
        const screenKey = `${sst || this.currentServerSideType}|${route || this.currentRoute}`;
        this.polling.enterScreen(screenKey, triggers, fresh);
        // a fresh screen counts its OnLoads from zero; the same screen re-rendered keeps the count
        // (the web's rule: an in-place re-render keeps counting unless the user edited since)
        if (fresh || screenKey !== this.onLoadScreen || this.userWroteSinceRender) this.onLoadFired.clear();
        this.onLoadScreen = screenKey;
        this.userWroteSinceRender = false;
        this.fireOnLoadTriggers(triggers);
        return;
      }

      // No inline children: load the component in the background.
      const prev = { ...this.viewNav() };
      this.currentRoute = route;
      this.currentServerSideType = sst;
      if (id) this.currentComponentId = id;
      void this.session.api
        .runAction({
          route,
          consumedRoute: this.currentConsumedRoute,
          actionId: '',
          serverSideType: sst || null,
          initiatorComponentId: id || 'ux_main',
          embeddedChrome: this.embeddedChrome,
          componentState: {},
          appState: this.session.appState,
          parameters: {},
        })
        .then((inc) => this.applyIncrement(inc as Json))
        .catch((e) => {
          Object.assign(this, prev);
          this.publish({ ...this.view, loading: false, error: errorText(e) });
        });
      return;
    }

    this.publish({ component, state, data, loading: false, error: null, version: this.view.version + 1 });
  }

  private viewNav() {
    return {
      currentRoute: this.currentRoute,
      currentConsumedRoute: this.currentConsumedRoute,
      currentServerSideType: this.currentServerSideType,
      currentComponentId: this.currentComponentId,
    };
  }

  /** Fires OnLoad actions such as the Crud `search` (with its default paging state seeded). */
  private fireOnLoadTriggers(triggers: Json[]): void {
    for (const trigger of triggers) {
      if (String(trigger['type']).toLowerCase() !== 'onload') continue;
      if (isTimedOnLoad(trigger)) continue; // delayed: the polling scheduler owns it
      const actionId = str(trigger['actionId']);
      if (!actionId) continue;
      if (!claimOnLoad(this.onLoadFired, actionId, trigger['times'])) continue;
      if (actionId === 'search') this.seedSearchState();
      void this.runAction(actionId, undefined, true);
    }
  }

  /** The page size the screen's listing declares (null = none): seeded before the 10 default. */
  private declaredPageSize: number | null = null;

  seedSearchState(): void {
    const s = this.currentComponentState;
    // conformance/client/listing-controls.json: the user's pick (state `size`) > the route's
    // `size` > the declared default > 10 — written before the route's raw text is copied in
    if (s['size'] === undefined) {
      s['size'] = effectivePageSize({ url: routeQueryOf(this.currentRoute)['size'], declared: this.declaredPageSize });
    }
    seedSearchFromRoute(s, this.currentRoute);
  }

  /** A message's / a finished task's action: a route navigates, an action id runs here. */
  private runToastAction(action: TaskAction | ToastAction): void {
    if (action.route) {
      this.handleCommand({ type: 'NavigateTo', data: action.route });
      return;
    }
    if (action.actionId) void this.runAction(action.actionId, (action.parameters as Json) ?? {});
  }

  /** `_progress-cancel`: asks the server to stop the task (it answers it, cancelled). */
  private async cancelTask(taskId: string): Promise<void> {
    try {
      const increment = await this.session.api.runAction({
        route: this.currentRoute,
        consumedRoute: this.currentConsumedRoute,
        actionId: '_progress-cancel',
        serverSideType: this.currentServerSideType || null,
        initiatorComponentId: this.currentComponentId,
        embeddedChrome: this.embeddedChrome,
        componentState: {},
        appState: this.session.appState,
        parameters: { taskId },
      });
      for (const cmd of asArray((increment as Json)?.['commands'])) {
        if (str(cmd['type']) === 'Progress') this.handleCommand(cmd);
      }
    } catch (e) {
      this.session.notify(null, `The task could not be cancelled: ${errorText(e)}`, 'error');
    }
  }

  /** Start / end of a task, said to the screen reader (politely). */
  private announceTaskEvents(events: TaskEvent[]): void {
    for (const event of events) {
      if (!event) continue;
      announceLive(event.kind === 'started' ? `${event.task.title || 'Task'} started` : finishedAnnouncement(event.task), false);
    }
  }

  private handleCommand(cmd: Json, origin?: IncrementOrigin): void {
    const type = str(cmd['type']);
    const cmdData = cmd['data'];
    switch (type) {
      case 'Progress': {
        // a long-running task (LongTask): upserted in the session's task center by taskId
        const progress = progressOf(cmdData);
        if (!progress) break;
        if (origin?.taskIds && !origin.taskIds.has(progress.taskId)) {
          origin.taskIds.add(progress.taskId);
          // remembered for this session: if the stream breaks, the task can be resumed
          if (progress.state === 'running') {
            this.session.reattach.remember(progress.taskId, {
              api: this.session.api,
              route: this.currentRoute,
              serverSideType: this.resolveActionTarget(origin.actionId) || null,
            });
          }
          this.session.reattach.streamStarted(progress.taskId);
        }
        if (progress.state !== 'running') this.session.reattach.forget(progress.taskId);
        const event = this.session.tasks.upsert(progress, {
          cancel: () => void this.cancelTask(progress.taskId),
          retry: origin ? () => void this.runAction(origin.actionId, origin.parameters) : undefined,
          runAction: (a) => this.runToastAction(a),
        });
        this.announceTaskEvents([event]);
        break;
      }
      case 'NotificationsChanged':
        // the inbox changed (normally on the live-updates stream, handled by the shell too)
        this.session.inbox.apply(inboxChangeOf(cmdData));
        break;
      case 'SetWindowTitle': {
        const title = typeof cmdData === 'string' ? cmdData : str((cmdData as Json)?.['title']);
        // the window is the host's: an embedded page never names it (nor is announced as a new screen)
        if (this.windowless) break;
        if (title && !title.startsWith('[')) {
          this.windowTitle = title;
          this.session.setTitle(title);
          this.onTitle?.(title);
          const page = retitled(this.view.component, title);
          if (page) this.publish({ ...this.view, component: page });
          // Navigating in a native app replaces the screen without any platform-level signal a
          // screen reader would pick up on its own, so it is announced here — the mobile
          // counterpart of the web renderers' live-region announcement.
          announce(title);
        }
        break;
      }
      case 'NavigateTo': {
        const href = typeof cmdData === 'string' ? cmdData : str((cmdData as Json)?.['href']);
        if (!href) break;
        const navTarget = { label: '', route: href, consumedRoute: '', serverSideType: '' }; // a route is no title: the screen shows its own
        if (this.stackNavigator) {
          // a screen already on the stack is gone back to; a saved form gives its place to the record,
          // and a load that only redirects gives its place to where it sends
          this.stackNavigator(navTarget, this.redirecting || (isFormRoute(this.currentRoute) && !isFormRoute(href)));
        } else if (this.detailOpener) {
          this.detailOpener(navTarget);
        } else {
          this.session.openView({ label: '', route: href, consumedRoute: '', serverSideType: '' });
        }
        break;
      }
      case 'RunAction': {
        const actionId = str((cmdData as Json)?.['actionId']);
        if (actionId) {
          if (actionId === 'search') this.seedSearchState();
          void this.runAction(actionId, undefined, true);
        }
        break;
      }
      case 'MarkAsDirty':
        // asked for explicitly (a server command, a flow's MarkDirty step): unsaved changes even
        // on a page that does not track its edits — the web's dirtyGuard, which marks on the command
        this.setDirty(true, true);
        break;
      case 'MarkAsClean':
        this.setDirty(this.typedSince && this.dirty);
        break;
      case 'DispatchEvent':
        if (this.applyBubblingEvent(cmdData as Json)) break;
        this.dispatchNamedEvent(cmdData as Json);
        break;
      case 'CloseModal':
        this.session.closeTopOverlay();
        this.dispatchNamedEvent(cmdData as Json);
        break;
      case 'DownloadFile': {
        // a Document (or a listing export): previewed in the system browser sheet when it sits
        // behind a single-use URL, else written to the cache and handed to the share sheet /
        // the app that opens it. `print` takes the same path — print it from there.
        presentDocument(cmdData as FileDownloadData, this.session.api.baseUrl).catch((e) => {
          this.session.notify(null, String((e as Error)?.message ?? e), 'error');
        });
        break;
      }
      case 'Print':
        // no native print of a rendered screen: said, not silently dropped (see the docs)
        announceLive('Printing is not available in the mobile app', false);
        break;
      case 'UpdateHeaderValue': {
        // a live header value (the business date…): repaint the drawer's header values and say so
        const change = this.session.headerValues.update(str((cmdData as Json)?.['id']), str((cmdData as Json)?.['value']));
        if (change) announceLive(change, false);
        break;
      }
      case 'Focus':
        // the field the server sends the user to (UICommand.focus), drawn anew by the publish
        if (typeof cmdData === 'string' && cmdData) {
          this.requestFocus(cmdData);
          this.publish({ ...this.view, state: { ...this.currentComponentState }, version: this.view.version + 1 });
        }
        break;
      case 'Announce': {
        // Tell assistive tech what happened (the Redwood `announcement` slot). Draws nothing.
        const text = typeof cmdData === 'string' ? cmdData : str((cmdData as Json)?.['text']);
        announceLive(text, (cmdData as Json)?.['assertive'] === true);
        break;
      }
      default:
        break;
    }
  }

  /**
   * The web's DOM events a server dispatches for the form AROUND the component (a @Searchable
   * selector's pick: `value-changed {fieldId, value}`, `data-changed {key, value}`,
   * `close-modal-requested`): applied to the view that holds the field — the opener when this view
   * is an overlay's content, else this one. True when handled (it is not a bus event then).
   */
  private applyBubblingEvent(cmdData: Json | null | undefined): boolean {
    const eventName = str(cmdData?.['eventName']);
    const detail = (cmdData?.['detail'] as Json | null | undefined) ?? {};
    const holder = this.openerController ?? this;
    if (eventName === 'value-changed' && typeof detail['fieldId'] === 'string' && detail['fieldId']) {
      holder.putState(detail['fieldId'], detail['value']);
      return true;
    }
    if (eventName === 'data-changed' && typeof detail['key'] === 'string' && detail['key']) {
      holder.putData(detail['key'], detail['value']);
      return true;
    }
    if (eventName === 'close-modal-requested') {
      this.session.closeTopOverlay();
      return true;
    }
    return false;
  }

  /** One entry of the view's data (a resolved label `<field>-label`), re-rendered. */
  putData(key: string, value: unknown): void {
    const data = this.view.data && typeof this.view.data === 'object' && !Array.isArray(this.view.data) ? (this.view.data as Json) : {};
    this.publish({ ...this.view, data: { ...data, [key]: value } });
  }

  private dispatchNamedEvent(cmdData: Json | null | undefined): void {
    // Only object payloads get the __source stamp, so legacy events keep their shape.
    const event = namedEventOf(cmdData, this.emitsName);
    if (event) this.session.dispatchEvent(event.eventName, event.payload);
  }

  /** Set by a renderer that remounts what it draws when the version changes: a part of a stream
   *  that stays on its screen keeps the version, so nothing under a scrolling finger is remounted. */
  keepsPlaceOnStream = false;
  private streamPartOf: string | null = null;

  private publish(view: RenderedView): void {
    if (this.keepsPlaceOnStream && this.streamPartOf === this.screenKey()) view = { ...view, version: this.view.version };
    this.view = view;
    this.onRender(view);
    // a YAML record page is named by the server before its record arrives ("28"): once its own
    // title template resolves ("Voyager 1"), the title follows it — silently (core/windowTitle.ts)
    const title = this.windowless ? '' : resolvedPageTitle(view.component, view.state ?? {}, view.data);
    if (title && title !== this.windowTitle) {
      this.windowTitle = title;
      this.session.setTitle(title);
      this.onTitle?.(title);
    }
  }

  /** The title last shown for this screen (SetWindowTitle, or the page's own once resolved). */
  private windowTitle = '';
  /** The title the answer being applied brings: its commands run after its page is drawn. */
  private titleComing = '';
}

/** The title of every validation notice, ours and the server's (ServerConstraintCheck.TITLE). */
const INVALID_TITLE = 'There are validation errors';
let invalidKeys = 0;

/** The window title an answer's commands set ('' = none). */
function windowTitleIn(commands: unknown): string {
  const data = asArray(commands).filter((c) => c['type'] === 'SetWindowTitle').at(-1)?.['data'];
  const title = typeof data === 'string' ? data : str((data as Json | null | undefined)?.['title']);
  return title.startsWith('[') ? '' : title;
}


/** Whether an edit changed a value (arrays/objects by content: a multi-select re-sends a new array). */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
}

/** A restAction's body against ctx: when the request declares JSON, every scope is JSON-escaped first
 *  (a quote or a newline in a value broke the body: 400), as on the web (libs/mateu jsonTemplate.ts). */
function bodyOf(target: Json, headers: Record<string, string>, ctx: Record<string, unknown>): string {
  const template = str(target['body']);
  return interpolate(template, declaresJson(headers) ? jsonSafeContext(ctx) : ctx);
}

/** The text entries of a `_restfetchError.fieldErrors` (field → message), undefined when none. */
function textEntriesOf(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) if (typeof v === 'string' && v.trim()) out[k] = v;
  return Object.keys(out).length ? out : undefined;
}

/** A direct call's error answer: its status, what the service said and the fields it named. */
async function serviceFailureOf(res: Response): Promise<ExternalServiceError> {
  let text: string | undefined;
  try {
    text = await res.text();
  } catch {
    text = undefined;
  }
  return new ExternalServiceError(res.status, serviceMessageOf(text), serviceFieldErrorsOf(text));
}

/** A flow command that navigates inside the app (an absolute http(s) url opens elsewhere, asking nothing). */
/** The `Flow` command's data a declared action carries, if its flow waits. */
function waitingFlowOf(commands: Json[] | undefined): FlowData | undefined {
  return Array.isArray(commands) && commands.length === 1 && commands[0]?.type === FLOW_COMMAND
    ? (commands[0].data as FlowData) : undefined;
}

function flowNavigationLeavesApp(command: Json): boolean {
  if (str(command['type']) !== 'NavigateTo') return false;
  const data = command['data'];
  const href = typeof data === 'string' ? data : str((data as Json | null)?.['href']);
  return !!href && !/^[a-z][a-z0-9+.-]*:/i.test(href);
}
