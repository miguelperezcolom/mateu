// Test a Mateu UI with no browser and no server (EXPERIMENTAL: the API may still change) — the
// TypeScript twin of Java's io.mateu:mateu-test, .NET's Mateu.AspNetCore.Testing and Python's
// mateu_ui.testing.
//
// `MateuTest` wires Mateu exactly as `createMateu` does in the app, then opens routes the way a
// renderer would and lets the test read what renders (`Screen`), type into fields and press
// buttons. What a test reads is the /mateu/v3/sync answer every renderer receives, so a passing
// test means the screen really looks and behaves that way:
//
//   import { MateuTest } from "@mateu-io/server/testing";
//
//   const mateu = MateuTest.start([Shell, Products]);
//   const products = await mateu.open("/products");
//   expect(products.listing().total).toBe(4);
//   await products.button("New").press();
//   await products.field("name").set("Kettle");
//   await products.button("Save").press();
//
// Client-side rules, REST sources called from the browser and scripts are not run: they are
// reported as declared, never evaluated. A `Screen` is one user's tab. Every gesture is async.
import { createSyncHandler, type HandlerOptions } from "../core/handler.js";
import { errorIncrement } from "../core/errors.js";
import { MateuRegistry } from "../core/registry.js";
import { withRequest, type CallerIdentity, type RunActionRq } from "../core/request.js";
import type { SyncHandler } from "../core/sync.js";
import { UserFacingException } from "../uidl/messages.js";

type Obj = Record<string, unknown>;
const MAX_DEPTH = 40;

/** A failed expectation against a `Screen` (no such field, a disabled button pressed…); the message says what there is instead. */
export class MateuTestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MateuTestError";
  }
}

/** A message (toast) the UI showed. */
export class Message {
  readonly variant: string;
  readonly title: string;
  readonly text: string;
  constructor(readonly wire: Obj) {
    this.variant = s(wire["variant"]);
    this.title = s(wire["title"]);
    this.text = s(wire["text"]);
  }
  get isError(): boolean {
    return this.variant.toLowerCase() === "error";
  }
  toString(): string {
    return `Message(${this.variant}, ${this.title}, ${this.text})`;
  }
}

/** A command the server sent (NavigateTo, SetWindowTitle, CloseModal…), applied. */
export class Command {
  constructor(
    readonly type: string,
    readonly data: unknown,
  ) {}
}

/** A Mateu backend in the test's process. */
export class MateuTest {
  readonly handler: SyncHandler;

  /** `classes` and `options` are what `createMateu` takes (the `@app` / `@ui` classes, `translator`, `specsDir`…). */
  constructor(classes: Function[] | MateuRegistry, options: HandlerOptions = {}) {
    this.handler = createSyncHandler(classes instanceof MateuRegistry ? classes : new MateuRegistry(classes), options);
  }

  static start(classes: Function[] | MateuRegistry, options: HandlerOptions = {}): MateuTest {
    return new MateuTest(classes, options);
  }

  /** Opens `route` as `identity` (undefined = anonymous), as a browser landing on it. */
  async open(route: string, identity?: CallerIdentity | null): Promise<Screen> {
    const screen = new Screen(this, identity ?? null);
    await screen.navigate(route);
    return screen;
  }

  /** The raw exchange: one request (the JSON a renderer posts) → the answer, as wire JSON. */
  async exchange(request: RunActionRq, identity?: CallerIdentity | null): Promise<Obj> {
    let increment: unknown;
    try {
      increment = await withRequest({ identity: identity ?? null, locale: null, headers: {}, query: {} }, () => this.handler.handle(structuredClone(request)));
    } catch (error) {
      if (!forTheUser(error)) throw error;
      increment = errorIncrement(error, "test", false, request.actionId ?? null);
    }
    return JSON.parse(JSON.stringify(increment)) as Obj;
  }

  /** A signed-in user with these roles, for the access rules. */
  static user(...roles: string[]): CallerIdentity {
    return { name: "test-user", roles };
  }
}

/** Whether the error boundary shows `error` as written — what a test expects to read as a message. */
function forTheUser(error: unknown): boolean {
  const seen = new Set<unknown>();
  let e: unknown = error;
  while (e !== undefined && e !== null && !seen.has(e)) {
    seen.add(e);
    if (e instanceof UserFacingException) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

function s(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The address a PushStateToHistory leaves in the browser's bar, composed like
 * mateu-ux.routeChangedListener: a mediator's internal push (`/P-005` from a crud's record view) is
 * relative to the consumed route of the ux showing it (`/products`).
 */
export function addressOf(pushed: string, consumedRoute: string): string {
  if ((pushed === "" || pushed.startsWith("/")) && consumedRoute && consumedRoute !== "_empty" && consumedRoute.startsWith("/") && !pushed.startsWith(consumedRoute)) {
    return consumedRoute + pushed;
  }
  return pushed;
}

function collect(root: unknown, accept: (n: Obj) => boolean): Obj[] {
  const out: Obj[] = [];
  const seen = new Set<unknown>();
  const walk = (node: unknown): void => {
    if (node === null || node === undefined || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const v of node) walk(v);
      return;
    }
    const o = node as Obj;
    if (accept(o)) out.push(o);
    for (const v of Object.values(o)) walk(v);
  };
  walk(root);
  return out;
}

function containsText(node: unknown, text: string): boolean {
  if (typeof node === "string") return node.includes(text);
  if (Array.isArray(node)) return node.some((v) => containsText(v, text));
  if (isObj(node)) return Object.entries(node).some(([k, v]) => k !== "id" && k !== "type" && k !== "serverSideType" && !k.endsWith("Id") && containsText(v, text));
  return node !== null && node !== undefined && typeof node !== "boolean" && String(node) === text;
}

const clone = <T>(v: T): T => structuredClone(v);

/** One place a component is drawn: the page, or a dialog/drawer over it. */
class Frame {
  route = "";
  consumedRoute = "";
  serverSideType = "";
  componentId = "";
  orchestratorType = "";
  orchestratorRoute = "";
  overlayTitle = "";
  opener?: Frame;
  hops = 0;
  component: Obj = {};
  serverSide: Obj = {};
  state: Obj = {};
  data: Obj = {};
  seed: Obj = {};
  actions: Obj[] = [];

  adopt(serverSide: Obj): void {
    this.serverSide = serverSide;
    if (!Object.keys(this.component).length || !this.opener) this.component = serverSide;
    if (s(serverSide["id"])) this.componentId = s(serverSide["id"]);
    const sst = s(serverSide["serverSideType"]);
    if (sst) this.serverSideType = sst;
    if (s(serverSide["route"]) && !this.opener && !this.route) this.route = s(serverSide["route"]);
    this.actions = ((serverSide["actions"] as unknown[]) ?? []).filter(isObj);
    const initial = serverSide["initialData"];
    if (isObj(initial)) {
      Object.assign(this.state, clone(initial));
      if ("_componentRoute" in initial && sst && !this.orchestratorType) {
        this.orchestratorType = sst;
        this.orchestratorRoute = s(initial["_componentRoute"]);
      }
    }
  }

  action(actionId: string): Obj | undefined {
    return this.actions.find((a) => a["id"] === actionId);
  }

  owns(actionId: string): boolean {
    return this.actions.some((a) => {
      const i = s(a["id"]);
      return i === actionId || (i.endsWith("*") && actionId.startsWith(i.slice(0, -1)));
    });
  }

  targetFor(actionId: string): Frame {
    const bubbles = !this.owns(actionId) || Boolean(this.action(actionId)?.["bubble"]);
    if (bubbles && this.opener) {
      const t = new Frame();
      [t.route, t.consumedRoute, t.serverSideType] = [this.opener.route, this.opener.consumedRoute, this.opener.serverSideType];
      return t;
    }
    if (bubbles && this.orchestratorType && this.orchestratorType !== this.serverSideType && this.route.startsWith(this.orchestratorRoute)) {
      const t = new Frame();
      [t.route, t.consumedRoute, t.serverSideType] = [this.route, this.consumedRoute, this.orchestratorType];
      return t;
    }
    return this;
  }

  seedSearch(): void {
    this.state["page"] ??= 0;
    this.state["size"] ??= 10;
    this.state["sort"] ??= [];
    this.state["searchText"] ??= "";
  }
}

type Thunk = () => Promise<void>;

/**
 * One browser tab on a Mateu UI, with no browser: what is on screen and the gestures a user makes
 * on it. Every gesture sends the request a renderer would send and applies the answer as the
 * renderers do — following an app shell to its home, a crud to its listing, a navigation to its
 * target, running the listing's first search and stacking dialogs and drawers.
 */
export class Screen {
  private frames: Frame[] = [new Frame()];
  private _messages: Message[] = [];
  private _commands: Command[] = [];
  private appState: Obj = {};
  private app: Obj = {};
  private windowTitle = "";
  private depth = 0;
  private later: Thunk[][] = [];
  /** The address in the browser's bar. */
  route = "";

  constructor(
    private readonly mateu: MateuTest,
    private readonly identity: CallerIdentity | null,
  ) {}

  // ── what is on screen ──────────────────────────────────────────────────────────────────

  /** The window title (SetWindowTitle), else the page header's title. */
  get title(): string {
    return this.windowTitle || this.pageTitle;
  }

  get pageTitle(): string {
    for (const node of collect(this.top.component, (n) => "title" in n)) {
      if (["Page", "Form", "Crud", "App"].includes(s(node["type"])) && s(node["title"])) return s(node["title"]);
    }
    return "";
  }

  /** The app shell's menu labels ("Group > Entry" inside a group). */
  get menu(): string[] {
    const out: string[] = [];
    const walk = (options: unknown, prefix: string): void => {
      for (const o of (options as Obj[] | undefined) ?? []) {
        const label = prefix + s(o["label"]);
        const children = [...((o["submenus"] as Obj[]) ?? []), ...((o["children"] as Obj[]) ?? [])];
        if (children.length) walk(children, label + " > ");
        else out.push(label);
      }
    };
    walk(this.app["menu"], "");
    return out;
  }

  /** The fields on screen (the top dialog/drawer when one is open); not a listing's filters. */
  get fields(): Field[] {
    const frame = this.top;
    const filters = new Set<unknown>();
    for (const crud of Screen.cruds(frame)) for (const f of ((crud["metadata"] as Obj)["filters"] as unknown[]) ?? []) filters.add(f);
    return collect(frame.component, (n) => n["type"] === "FormField")
      .filter((n) => s(n["fieldId"]) && !filters.has(n))
      .map((n) => new Field(this, frame, n));
  }

  /** A field by id or label; fails listing the fields there are. */
  field(idOrLabel: string): Field {
    const found = this.findField(idOrLabel);
    if (!found) throw new MateuTestError(`No field "${idOrLabel}" on ${this.where}. Fields: ${JSON.stringify(this.fields.map((f) => f.id))}`);
    return found;
  }

  hasField(idOrLabel: string): boolean {
    return this.findField(idOrLabel) !== undefined;
  }

  private findField(key: string): Field | undefined {
    const all = this.fields;
    return all.find((f) => f.id === key) ?? all.find((f) => f.label.toLowerCase() === key.toLowerCase());
  }

  /** The buttons on screen (toolbar, form buttons, listing toolbar), in order. */
  get buttons(): Button[] {
    const frame = this.top;
    const nodes = collect(frame.component, (n) => n["type"] === "Button");
    for (const n of collect(frame.component, (n) => "actionId" in n && "label" in n && !("type" in n) && !("fieldId" in n))) {
      if (!nodes.includes(n)) nodes.push(n);
    }
    return nodes.map((n) => new Button(this, frame, n));
  }

  /** A button by label, id or action id; fails listing the buttons there are. */
  button(labelOrAction: string): Button {
    const found = this.findButton(labelOrAction);
    if (!found) throw new MateuTestError(`No button "${labelOrAction}" on ${this.where}. Buttons: ${this.buttons.map(String).join(", ")}`);
    return found;
  }

  hasButton(labelOrAction: string): boolean {
    return this.findButton(labelOrAction) !== undefined;
  }

  private findButton(key: string): Button | undefined {
    const all = this.buttons;
    return (
      all.find((b) => b.label === key) ?? all.find((b) => b.label.toLowerCase() === key.toLowerCase()) ?? all.find((b) => b.actionId.toLowerCase() === key.toLowerCase())
    );
  }

  /** The listing on screen; fails when there is none. */
  listing(): Listing {
    const cruds = Screen.cruds(this.top);
    if (!cruds.length) throw new MateuTestError("No listing on " + this.where);
    return new Listing(this, this.top, cruds[0]!);
  }

  get hasListing(): boolean {
    return Screen.cruds(this.top).length > 0;
  }

  private static cruds(frame: Frame): Obj[] {
    return collect(frame.component, (n) => isObj(n["metadata"]) && (n["metadata"] as Obj)["type"] === "Crud");
  }

  /** Whether this text is on screen: a title, label, text, value, cell or message. */
  shows(text: string): boolean {
    const frame = this.top;
    return (
      this.title.includes(text) ||
      this._messages.some((m) => m.text.includes(text) || m.title.includes(text)) ||
      [frame.component, frame.state, frame.data].some((x) => containsText(x, text))
    );
  }

  /** The messages (toasts) the last gesture produced. */
  get messages(): Message[] {
    return [...this._messages];
  }

  get lastMessage(): Message {
    const last = this._messages[this._messages.length - 1];
    if (!last) throw new MateuTestError("The last gesture showed no message, on " + this.where);
    return last;
  }

  /** The commands the server sent for the last gesture, already applied. */
  get commands(): Command[] {
    return [...this._commands];
  }

  get hasOverlay(): boolean {
    return this.frames.length > 1;
  }

  get overlayTitle(): string {
    return this.hasOverlay ? this.top.overlayTitle : "";
  }

  /** Closes the top dialog or drawer the way its ✕ does (nothing is sent). */
  closeOverlay(): Screen {
    if (!this.hasOverlay) throw new MateuTestError("No dialog or drawer is open on " + this.where);
    this.frames.pop();
    return this;
  }

  /** The state the screen sends with its next action (a copy). */
  get state(): Obj {
    return clone(this.top.state);
  }

  /** The component tree on screen, as the wire JSON. */
  get component(): Obj {
    return this.top.component;
  }

  // ── gestures ──────────────────────────────────────────────────────────────────────────

  /** Goes to a route, like typing it in the address bar (overlays close). */
  async navigate(route: string): Promise<Screen> {
    this.startGesture();
    await this.goTo(route);
    return this;
  }

  /** Runs an action of the screen by id, as a button or a trigger would. */
  async run(actionId: string, parameters: Obj = {}): Promise<Screen> {
    this.startGesture();
    await this.dispatch(this.top, actionId, { ...parameters });
    return this;
  }

  // ── the client ────────────────────────────────────────────────────────────────────────

  private get top(): Frame {
    return this.frames[this.frames.length - 1]!;
  }

  private get where(): string {
    return this.route || "the root";
  }

  /** @internal */
  startGesture(): void {
    this._messages = [];
    this._commands = [];
  }

  private async goTo(route: string): Promise<void> {
    const page = new Frame();
    this.frames = [page];
    this.route = route;
    // a fresh load, as a browser landing on the URL sends it
    await this.load(page, route, "_empty", "");
  }

  /** @internal */
  async dispatch(frame: Frame, actionId: string, parameters: Obj): Promise<void> {
    const later = this.later[this.later.length - 1];
    if (later) later.push(() => this.dispatchNow(frame, actionId, parameters));
    else await this.dispatchNow(frame, actionId, parameters);
  }

  private async dispatchNow(frame: Frame, actionId: string, parameters: Obj): Promise<void> {
    const action = frame.action(actionId);
    if (action && isObj(action["restAction"])) throw new Error(`"${actionId}" calls a REST endpoint from the browser: the harness does not call it`);
    const target = frame.targetFor(actionId);
    await this.send(frame, this.request(target.route, target.consumedRoute, target.serverSideType, frame.componentId, clone(frame.state), parameters, actionId));
  }

  private async load(frame: Frame, route: string, consumed: string, sst: string): Promise<void> {
    const later = this.later[this.later.length - 1];
    if (later) later.push(() => this.loadNow(frame, route, consumed, sst));
    else await this.loadNow(frame, route, consumed, sst);
  }

  private async loadNow(frame: Frame, route: string, consumed: string, sst: string): Promise<void> {
    [frame.route, frame.consumedRoute, frame.serverSideType] = [route, consumed, sst];
    await this.send(frame, this.request(route, consumed, sst, frame.componentId, clone(frame.seed), {}, ""));
  }

  private request(route: string, consumed: string, sst: string, componentId: string, state: Obj, parameters: Obj, actionId: string): RunActionRq {
    return {
      route,
      consumedRoute: consumed,
      serverSideType: sst || null,
      initiatorComponentId: componentId || "ux",
      componentState: state,
      appState: clone(this.appState),
      parameters,
      actionId,
    };
  }

  private async send(frame: Frame, rq: RunActionRq): Promise<void> {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) {
      this.depth = 0;
      throw new MateuTestError(`The UI keeps loading (more than ${MAX_DEPTH} chained requests) on ${this.where}`);
    }
    try {
      const answer = await this.mateu.exchange(rq, this.identity);
      const followUps: Thunk[] = [];
      this.later.push(followUps);
      try {
        this.apply(frame, answer);
      } finally {
        this.later.pop();
      }
      for (const followUp of followUps) await followUp();
    } finally {
      this.depth -= 1;
    }
  }

  private apply(frame: Frame, answer: Obj): void {
    for (const fragment of (answer["fragments"] as unknown[]) ?? []) if (isObj(fragment)) this.applyFragment(frame, fragment);
    for (const m of (answer["messages"] as unknown[]) ?? []) if (isObj(m)) this._messages.push(new Message(m));
    if (isObj(answer["appState"])) Object.assign(this.appState, answer["appState"]);
    for (const c of (answer["commands"] as unknown[]) ?? []) {
      if (!isObj(c)) continue;
      const command = new Command(s(c["type"]), c["data"]);
      this._commands.push(command);
      this.applyCommand(frame, command);
    }
  }

  // Called while an answer is applied: the loads and dispatches it starts are queued (`later`) and
  // run, in order, once the whole answer is in — so the floating promises below are settled ones.
  private applyCommand(frame: Frame, command: Command): void {
    const data = command.data;
    if (command.type === "SetWindowTitle") this.windowTitle = s(data);
    else if (command.type === "NavigateTo") {
      const target = isObj(data) ? s(data["route"]) : s(data);
      if (target) void this.goTo(target);
    } else if (command.type === "PushStateToHistory") {
      if (s(data)) this.route = addressOf(s(data), frame.consumedRoute);
    } else if (command.type === "CloseModal") {
      if (this.frames.length > 1) {
        const victim = this.frames.includes(frame) && frame !== this.frames[0] ? frame : this.top;
        this.frames.splice(this.frames.indexOf(victim), 1);
      }
    } else if (command.type === "RunAction") {
      const d = isObj(data) ? data : {};
      const actionId = isObj(data) ? s(d["actionId"]) : s(data);
      if (actionId) void this.dispatch(this.frames.includes(frame) ? frame : this.top, actionId, { ...((d["parameters"] as Obj) ?? {}) });
    }
  }

  private replace(old: Frame, next: Frame): void {
    this.frames = this.frames.map((f) => (f === old ? next : f));
  }

  private applyFragment(frame: Frame, fragment: Obj): void {
    const component = fragment["component"];
    const state: Obj = isObj(fragment["state"]) ? (fragment["state"] as Obj) : {};
    const data = fragment["data"];
    if (!isObj(component) || !Object.keys(component).length) {
      if (isObj(data) && Object.keys(data).length) {
        Object.assign(frame.data, data);
        return;
      }
      if ("_route" in state && "_componentRoute" in state) {
        // a crud moving between its own routes (list, /new, /{id}, /{id}/edit)
        const base = s(state["_componentRoute"]) || frame.consumedRoute;
        const inner = s(state["_route"]);
        const full = inner === "list" ? base : base + inner;
        const sst = frame.orchestratorType || frame.serverSideType;
        this.route = full;
        const next = new Frame();
        [next.orchestratorType, next.orchestratorRoute] = [sst, base];
        Object.assign(next.seed, frame.seed);
        this.replace(frame, next);
        void this.load(next, full, base, sst);
        return;
      }
      Object.assign(frame.state, state);
      return;
    }
    const metadata: Obj = isObj(component["metadata"]) ? (component["metadata"] as Obj) : {};
    const kind = s(metadata["type"]);
    if (fragment["action"] === "Add" && (kind === "Dialog" || kind === "Drawer")) {
      const overlay = new Frame();
      overlay.opener = frame;
      [overlay.route, overlay.consumedRoute] = [frame.route, frame.consumedRoute];
      [overlay.serverSideType, overlay.componentId] = [frame.serverSideType, frame.componentId];
      overlay.actions = [...frame.actions];
      overlay.overlayTitle = s(metadata["headerTitle"]);
      overlay.component = component;
      if (isObj(metadata["initialData"])) Object.assign(overlay.state, metadata["initialData"]);
      Object.assign(overlay.state, state);
      this.frames.push(overlay);
      const islands = collect(component, (n) => n["type"] === "ServerSide" && n !== component);
      if (islands.length) overlay.adopt(islands[0]!);
      return;
    }
    this.render(frame, component, state, data);
  }

  private render(frame: Frame, component: Obj, state: Obj, data: unknown): void {
    const metadata: Obj = isObj(component["metadata"]) ? (component["metadata"] as Obj) : {};
    const serverSide = component["type"] === "ServerSide";
    if (!serverSide && metadata["type"] === "App") {
      this.followHome(frame, metadata, {});
      return;
    }
    if (!serverSide) {
      frame.component = component;
      Object.assign(frame.state, state);
      return;
    }
    const children = (component["children"] as unknown[]) ?? [];
    if (!children.length) {
      // a component announced, loaded on its own
      const next = new Frame();
      next.componentId = s(component["id"]);
      Object.assign(next.seed, frame.seed);
      this.replace(frame, next);
      void this.load(next, s(component["route"]), frame.consumedRoute, s(component["serverSideType"]));
      return;
    }
    const first: Obj = isObj(children[0]) ? (children[0] as Obj) : {};
    const firstMetadata: Obj = isObj(first["metadata"]) ? (first["metadata"] as Obj) : {};
    if (first["type"] === "ClientSide" && firstMetadata["type"] === "App") {
      // a crud's (or an island's) chrome-less shell: what it shows is its home
      const seed: Obj = { ...((component["initialData"] as Obj) ?? {}), ...state };
      this.followHome(frame, firstMetadata, seed);
      return;
    }
    frame.adopt(component);
    Object.assign(frame.state, state);
    if (isObj(data)) Object.assign(frame.data, data);
    for (const t of (component["triggers"] as Obj[]) ?? []) {
      if (s(t["type"]).toLowerCase() !== "onload") continue;
      if (typeof t["timeoutMillis"] === "number" && t["timeoutMillis"] > 0) continue;
      const actionId = s(t["actionId"]);
      if (!actionId) continue;
      if (actionId === "search") frame.seedSearch();
      void this.dispatch(frame, actionId, {});
    }
  }

  private followHome(frame: Frame, app: Obj, seed: Obj): void {
    if (app["variant"] !== "MEDIATOR" || !Object.keys(this.app).length) this.app = app;
    const route = s(app["homeRoute"]);
    const consumed = s(app["homeConsumedRoute"]);
    const sst = s(app["homeServerSideType"]) || s(app["serverSideType"]);
    if (!route && !sst) return;
    frame.hops += 1;
    if (frame.hops > 8) throw new MateuTestError("The app shell keeps redirecting on " + this.where);
    const next = new Frame();
    next.hops = frame.hops;
    Object.assign(next.seed, seed);
    this.replace(frame, next);
    void this.load(next, route, consumed, sst);
  }
}

/** A field on a `Screen`. Typing changes the state the screen sends with its next action (an OnValueChange trigger fires). */
export class Field {
  constructor(
    private readonly screen: Screen,
    private readonly frame: Frame,
    private readonly node: Obj,
  ) {}

  get id(): string {
    return s(this.node["fieldId"]);
  }
  get label(): string {
    return s(this.node["label"]);
  }
  /** The current value, as the wire JSON (undefined when empty). */
  get value(): unknown {
    return this.frame.state[this.id];
  }
  get text(): string {
    return s(this.value);
  }
  get dataType(): string {
    return s(this.node["dataType"]);
  }
  get stereotype(): string {
    return s(this.node["stereotype"]);
  }
  get readOnly(): boolean {
    return this.node["readOnly"] === true;
  }
  get required(): boolean {
    return this.node["required"] === true;
  }
  /** The choices of a select / radio, as [value, label], in order. */
  get options(): [unknown, string][] {
    return ((this.node["options"] as Obj[]) ?? []).map((o) => [o["value"], s(o["label"])]);
  }

  /** Types a value (a string, number, boolean, enum member, array…); refused on a read-only field. */
  async set(value: unknown): Promise<Screen> {
    if (this.readOnly) throw new MateuTestError(`Field "${this.id}" is not editable`);
    this.frame.state[this.id] = value;
    this.screen.startGesture();
    for (const t of (this.frame.serverSide["triggers"] as Obj[]) ?? []) {
      if (s(t["type"]).toLowerCase() === "onvaluechange") {
        const prop = s(t["propertyName"]);
        if (!prop || prop === this.id) await this.screen.dispatch(this.frame, s(t["actionId"]), {});
      }
    }
    return this.screen;
  }

  toString(): string {
    return `${this.id} = ${this.text}`;
  }
}

/** A button on a `Screen`. */
export class Button {
  constructor(
    private readonly screen: Screen,
    private readonly frame: Frame,
    private readonly node: Obj,
  ) {}

  get label(): string {
    return s(this.node["label"]);
  }
  get actionId(): string {
    return s(this.node["actionId"]) || s(this.node["id"]);
  }
  get enabled(): boolean {
    return this.node["disabled"] !== true;
  }

  /** Presses it: runs its action (or follows its route) and applies the answer. */
  async press(): Promise<Screen> {
    if (!this.enabled) throw new MateuTestError(`Button "${String(this)}" is disabled`);
    const route = s(this.node["route"]);
    if (route) return this.screen.navigate(route);
    this.screen.startGesture();
    await this.screen.dispatch(this.frame, this.actionId, { ...((this.node["parameters"] as Obj) ?? {}) });
    return this.screen;
  }

  toString(): string {
    return this.label ? `${this.label} (${this.actionId})` : this.actionId;
  }
}

/** The listing on a `Screen`: columns, the rows of the page on show, searching, opening. */
export class Listing {
  constructor(
    private readonly screen: Screen,
    private readonly frame: Frame,
    private readonly crud: Obj,
  ) {}

  private get metadata(): Obj {
    return (this.crud["metadata"] as Obj) ?? {};
  }

  private columnNodes(): Obj[] {
    return collect(this.metadata["columns"], (n) => n["type"] === "GridColumn");
  }

  get columns(): string[] {
    return this.columnNodes().map((c) => s(c["id"]));
  }
  get columnLabels(): string[] {
    return this.columnNodes().map((c) => s(c["label"]));
  }

  private page(): Obj {
    const own = this.frame.data[s(this.crud["id"])];
    const isPage = (v: unknown): v is Obj => isObj(v) && isObj(v["page"]) && "content" in (v["page"] as Obj);
    if (isPage(own)) return own["page"] as Obj;
    for (const v of Object.values(this.frame.data)) if (isPage(v)) return v["page"] as Obj;
    return {};
  }

  get rows(): Row[] {
    const content = ((this.page()["content"] as unknown[]) ?? []).filter((r): r is Obj => isObj(r) && !("__mateuGroup" in r));
    return content.map((r, i) => new Row(this, i, r));
  }

  get total(): number {
    const total = this.page()["totalElements"];
    return typeof total === "number" ? total : this.rows.length;
  }

  /** A row by position (0 = first) or by the text of one of its cells. */
  row(key: number | string): Row {
    const rows = this.rows;
    if (typeof key === "number") {
      if (key < 0 || key >= rows.length) throw new MateuTestError(`The listing shows ${rows.length} rows, no row ${key}`);
      return rows[key]!;
    }
    const found = rows.find((r) => Object.values(r.values).some((v) => s(v) === key));
    if (!found) throw new MateuTestError(`No row shows "${key}". Rows: ${JSON.stringify(rows.map((r) => r.values))}`);
    return found;
  }

  async search(text: string | null | undefined): Promise<Screen> {
    this.frame.state["searchText"] = text ?? "";
    this.frame.state["page"] = 0;
    return this.runSearch();
  }

  async filter(filterId: string, value: unknown): Promise<Screen> {
    this.frame.state[filterId] = value;
    this.frame.state["page"] = 0;
    return this.runSearch();
  }

  async goToPage(page: number): Promise<Screen> {
    this.frame.state["page"] = page;
    return this.runSearch();
  }

  private async runSearch(): Promise<Screen> {
    this.frame.seedSearch();
    this.screen.startGesture();
    await this.screen.dispatch(this.frame, "search", {});
    return this.screen;
  }

  private get selectionKey(): string {
    return (s(this.crud["id"]) || "crud") + "_selected_items";
  }

  /** @internal */
  select(row: Row): void {
    const selected = [...((this.frame.state[this.selectionKey] as unknown[]) ?? [])];
    selected.push({ ...row.values });
    this.frame.state[this.selectionKey] = selected;
  }

  /** @internal */
  async open(row: Row): Promise<Screen> {
    let rowRoute = s(this.metadata["rowRoute"]);
    if (rowRoute) {
      for (const [k, v] of Object.entries(row.values)) rowRoute = rowRoute.split("${row." + k + "}").join(s(v));
      return this.screen.navigate(rowRoute);
    }
    const action = this.columnNodes().map((c) => s(c["actionId"])).find(Boolean) ?? "";
    if (!action) throw new MateuTestError("The rows of this listing do not open (no rowRoute, no view column)");
    this.screen.startGesture();
    await this.screen.dispatch(this.frame, action, { ...row.values, _clickedRow: { ...row.values } });
    return this.screen;
  }
}

/** A row of a `Listing`. */
export class Row {
  constructor(
    private readonly listing: Listing,
    readonly index: number,
    readonly values: Obj,
  ) {}

  get(columnId: string): unknown {
    return this.values[columnId];
  }

  /** Clicks it: opens the record. */
  open(): Promise<Screen> {
    return this.listing.open(this);
  }

  /** Ticks its selection box (for Delete and the bulk actions). */
  select(): Row {
    this.listing.select(this);
    return this;
  }
}
