/**
 * App-shell FLOWS (`actions:` with `steps:` on a `type: AppShell`, or `AppShell.actions` in code).
 * The wire App carries every declared action with its steps already lowered to `commands`; a menu
 * leaf whose `RunAction` rule names one runs those commands HERE, with no server round-trip. An id
 * the shell does not declare (or declares without steps) keeps the app-level server dispatch — the
 * same path as an app FAB.
 *
 * Pure: it only decides WHAT to do (a list of effects); AppRenderer performs them. Mirrors the web's
 * libs/mateu shellFlows.ts.
 */

import { interpolateUrl } from './expressions.ts';
import { evaluateCondition, FLOW_COMMAND, flowOfCommands, runFlow, type FlowData, type FlowHost, type FlowOutcome } from '../shared/mateuLib.ts';

type Json = Record<string, unknown>;

/** What a declared flow's commands read their `${…}` from: the page's state (the call's own
 *  parameters over it), data and the app's. */
export interface FlowContext {
  state?: Json;
  parameters?: Json;
  data?: unknown;
  appState?: Json;
  appData?: Json;
}

/**
 * A flow's command as it runs: a `NavigateTo` whose destination holds `${…}` (`orders/${state.id}`) is
 * interpolated against the page — each value percent-encoded by position, like a REST url — before it
 * navigates. Any other command, or one without placeholders, as it is. The web's
 * libs/mateu flowRunner.ts resolveFlowCommand: one rule.
 */
export function resolveFlowCommand<C extends { type?: unknown; data?: unknown }>(command: C, context?: FlowContext): C {
  if (!context || command?.type !== 'NavigateTo' || typeof command.data !== 'string' || !command.data.includes('${')) {
    return command;
  }
  const state = { ...(context.state ?? {}), ...(context.parameters ?? {}) };
  const route = interpolateUrl(command.data, {
    state,
    data: context.data ?? {},
    appState: context.appState ?? {},
    appData: context.appData ?? {},
  });
  return { ...command, data: route };
}

export interface ShellAction {
  id?: string;
  commands?: { type?: string; data?: unknown }[] | null;
  /** A client-side REST call (an action of the catalogue may be one instead of a flow). */
  restAction?: Record<string, unknown> | null;
}

// ── the app's ACTION catalogue (AppDto.actionCatalogue) ──────────────────────────────────────────
// Named client-runnable actions shared by the shell menu and every page. Registered from the App
// metadata when it arrives (like the REST source catalogue) so any controller can resolve an id its
// owner does not declare.

// The catalogue belongs to ONE app: each hub session owns an `ActionCatalogue`
// (MateuSession.actionCatalogue); the module-level functions act on the process-wide one, which the
// single-backend app uses.

export class ActionCatalogue {
  private entries: ShellAction[] = [];

  /** Registers the wire App's `actionCatalogue` (replaces the previous one). */
  register(entries: unknown): void {
    this.entries = Array.isArray(entries) ? (entries as ShellAction[]).filter((a) => a && typeof a.id === 'string') : [];
  }

  /** The registered catalogue. */
  get(): ShellAction[] {
    return this.entries;
  }
}

/** The process-wide catalogue: the single-backend app's (hub sessions own theirs). */
export const sharedActionCatalogue = new ActionCatalogue();

/** Registers the wire App's `actionCatalogue` (replaces the previous one). */
export function registerActionCatalogue(entries: unknown): void {
  sharedActionCatalogue.register(entries);
}

/** The registered catalogue. */
export function getActionCatalogue(): ShellAction[] {
  return sharedActionCatalogue.get();
}

/**
 * OWNER FIRST, then the catalogue: the action an id names. An id the owner declares wins — even
 * when its entry carries no flow (a server action of the owner); only an id the owner does NOT
 * declare is looked up in the catalogue. Undefined: nobody client-side knows it (server dispatch).
 */
export function resolveAction(
  actionId: string,
  owner: ShellAction[] | null | undefined,
  catalogue: ShellAction[] | null | undefined = sharedActionCatalogue.get(),
): ShellAction | undefined {
  const own = Array.isArray(owner) ? owner.find((a) => a && a.id === actionId) : undefined;
  if (own) return own;
  return Array.isArray(catalogue) ? catalogue.find((a) => a && a.id === actionId) : undefined;
}

/** Whether a resolved action runs in the client (a flow or a REST call). */
export function isClientRunnable(action: ShellAction | undefined): boolean {
  return !!action && ((Array.isArray(action.commands) && action.commands.length > 0) || !!action.restAction);
}

export interface FlowMenuItem {
  rules?: { action?: string; actionId?: string | null }[] | null;
}

export type ShellEffect =
  /** In-app navigation to a mount-relative route, like a menu route click. */
  | { kind: 'navigate'; route: string }
  /** A URL (scheme or //host): leaves the app. */
  | { kind: 'url'; url: string }
  /** Dispatch an app-level action to the server (today's behaviour of a menu RunAction rule). */
  | { kind: 'runAction'; actionId: string }
  /** Run a catalogue REST action client-side. */
  | { kind: 'restAction'; actionId: string; restAction: Record<string, unknown> }
  /** Emit a named event on the app event bus. */
  | { kind: 'event'; eventName: string; payload: unknown }
  /** Close the top overlay (optionally emitting the event it carries). */
  | { kind: 'closeOverlay'; eventName?: string; payload?: unknown };

/** The RunAction rule ids of a menu leaf, in order; empty for a navigating leaf. */
export function menuRuleActionIds(item: FlowMenuItem | null | undefined): string[] {
  const rules = item?.rules;
  if (!Array.isArray(rules)) return [];
  return rules
    .filter((r) => r && r.action === 'RunAction' && typeof r.actionId === 'string' && r.actionId)
    .map((r) => r.actionId as string);
}

/** Whether the leaf RUNS something instead of navigating. */
export function isRuleLeaf(item: FlowMenuItem | null | undefined): boolean {
  return Array.isArray(item?.rules) && (item!.rules as unknown[]).length > 0;
}

/** A menu entry as the shell walks it: a separator, a group of `submenus`, or a leaf. */
export interface WalkableMenuItem extends FlowMenuItem {
  separator?: boolean;
  submenus?: WalkableMenuItem[];
  route?: string;
  serverSideType?: string;
}

/**
 * The leaves that open a screen, depth-first in menu order — what the tab bar and the global
 * search offer. Separators are skipped, groups contribute their leaves, and a leaf that RUNS a
 * flow (rules) has no screen of its own: it is drawn in the drawer, never a tab.
 */
export function navigableMenuLeaves<T extends WalkableMenuItem>(items: T[]): T[] {
  const result: T[] = [];
  for (const item of items) {
    if (item.separator) continue;
    if (item.submenus && item.submenus.length > 0) {
      result.push(...navigableMenuLeaves(item.submenus as T[]));
    } else if (isRuleLeaf(item)) {
      continue;
    } else if (item.route || item.serverSideType) {
      result.push(item);
    }
  }
  return result;
}

/** The lowered commands of a declared shell flow, or undefined when the shell declares none. */
export function shellFlowFor(actions: ShellAction[] | null | undefined, actionId: string): ShellAction['commands'] | undefined {
  if (!Array.isArray(actions)) return undefined;
  const action = actions.find((a) => a && a.id === actionId);
  return action?.commands && action.commands.length ? action.commands : undefined;
}

/** A Navigate destination that is a route of the app (no scheme, no host), without leading slash. */
export function inAppRoute(destination: unknown): string | undefined {
  if (typeof destination !== 'string') return undefined;
  const d = destination.trim();
  if (d.startsWith('//')) return undefined;
  if (/^[a-z][a-z0-9+.-]*:/i.test(d)) return undefined;
  return d.replace(/^\/+/, '');
}

function eventOf(data: unknown): { eventName?: string; payload?: unknown } {
  if (!data || typeof data !== 'object') return {};
  const d = data as Json;
  const eventName = typeof d['eventName'] === 'string' ? (d['eventName'] as string) : undefined;
  return { eventName, payload: d['payload'] ?? d['detail'] ?? null };
}

/**
 * What clicking a rule leaf does, given the shell's declared actions and the app's catalogue:
 * OWNER FIRST (the shell), then the catalogue, else an app-level server action. A RunAction inside
 * a flow resolves the same way (bounded, so a flow naming itself cannot loop).
 */
export function menuLeafEffects(
  item: FlowMenuItem,
  actions: ShellAction[] | null | undefined,
  catalogue: ShellAction[] | null | undefined = sharedActionCatalogue.get(),
): ShellEffect[] {
  const effects: ShellEffect[] = [];
  for (const actionId of menuRuleActionIds(item)) actionEffects(actionId, actions, catalogue, effects, 0);
  return effects;
}

/** The effects of running one action id against an owner + catalogue. */
export function actionEffects(
  actionId: string,
  owner: ShellAction[] | null | undefined,
  catalogue: ShellAction[] | null | undefined,
  effects: ShellEffect[] = [],
  depth = 0,
): ShellEffect[] {
  const resolved = depth > 8 ? undefined : resolveAction(actionId, owner, catalogue);
  const commands = resolved?.commands && resolved.commands.length ? resolved.commands : undefined;
  if (!commands) {
    if (resolved?.restAction) effects.push({ kind: 'restAction', actionId, restAction: resolved.restAction });
    else effects.push({ kind: 'runAction', actionId });
    return effects;
  }
  for (const command of commands) commandEffects(command as Json, owner, catalogue, effects, depth);
  return effects;
}

/** The effects of one lowered command at app scope (a step of a flow that waits applies one). */
export function commandEffects(
  command: Json | null | undefined,
  owner: ShellAction[] | null | undefined,
  catalogue: ShellAction[] | null | undefined,
  effects: ShellEffect[] = [],
  depth = 0,
): ShellEffect[] {
  {
    switch (command?.type) {
      case 'NavigateTo': {
        const route = inAppRoute(command.data);
        if (route !== undefined) effects.push({ kind: 'navigate', route });
        else if (typeof command.data === 'string' && command.data) effects.push({ kind: 'url', url: command.data });
        break;
      }
      case 'RunAction': {
        const id = (command.data as Json | null)?.['actionId'];
        if (typeof id === 'string' && id) actionEffects(id, owner, catalogue, effects, depth + 1);
        break;
      }
      case 'DispatchEvent': {
        const { eventName, payload } = eventOf(command.data);
        if (eventName) effects.push({ kind: 'event', eventName, payload });
        break;
      }
      case 'CloseModal': {
        const { eventName, payload } = eventOf(command.data);
        effects.push(eventName ? { kind: 'closeOverlay', eventName, payload } : { kind: 'closeOverlay' });
        break;
      }
      // MarkAsClean / MarkAsDirty: the dirty flag lives on each screen's controller; the
      // shell's navigation remounts the screen, so at app scope there is nothing to mark.
      default:
        break;
    }
  }
  return effects;
}

/**
 * The flow that WAITS (3.4) a menu leaf runs: its first rule's action, when that action carries a
 * `Flow` command; otherwise undefined and the leaf runs its effects as before.
 */
export function menuLeafWaitingFlow(
  item: FlowMenuItem,
  actions: ShellAction[] | null | undefined,
  catalogue: ShellAction[] | null | undefined = sharedActionCatalogue.get(),
): { actionId: string; flow: FlowData } | undefined {
  const ids = menuRuleActionIds(item);
  if (ids.length !== 1) return undefined;
  const commands = resolveAction(ids[0], actions, catalogue)?.commands as Json[] | undefined;
  return Array.isArray(commands) && commands.length === 1 && commands[0]?.type === FLOW_COMMAND
    ? { actionId: ids[0], flow: commands[0].data as FlowData } : undefined;
}

/** What a menu flow needs from the app shell. */
export interface ShellFlowSurface {
  actions: ShellAction[] | null | undefined;
  catalogue: ShellAction[] | null | undefined;
  /** Runs one effect (navigate, url, event, closeOverlay) as a menu leaf does. */
  effect(effect: ShellEffect): void;
  /** Runs an app-level server (or REST) action and says how it ended. */
  runAppAction(actionId: string): Promise<FlowOutcome>;
  appState(): Json;
  /** The route parameters of the screen on view. */
  route(): Json;
  alive(): boolean;
  notify(text: string): void;
}

/**
 * Runs a menu flow that waits, at app scope: its state and data are empty, it reads appState,
 * appData and the route (the web's mateu-app runShellFlow). A RunAction to an action the shell or
 * the catalogue declares runs that flow; any other goes to the server on the app's rail.
 */
export function runShellFlow(actionId: string, flow: FlowData, surface: ShellFlowSurface): Promise<FlowOutcome> {
  const scope = () => ({ state: {}, data: {}, appState: surface.appState() ?? {}, appData: {}, route: surface.route() ?? {} });
  const host: FlowHost = {
    owner: 'shell',
    apply: (command) => {
      const resolved = resolveFlowCommand(command as unknown as Json, scope());
      for (const effect of commandEffects(resolved, surface.actions, surface.catalogue)) {
        // a RunAction command reaches here only when the interpreter replays a plain flow: the
        // server leg is the interpreter's (host.run), never a fire-and-forget effect
        if (effect.kind === 'runAction' || effect.kind === 'restAction') continue;
        surface.effect(effect);
      }
      return 'stay';
    },
    run: (id) => surface.runAppAction(id).catch((): FlowOutcome => 'error'),
    flowOf: (id) => flowOfCommands(resolveAction(id, surface.actions, surface.catalogue)?.commands as never),
    condition: (expr) => evaluateCondition(expr, scope()),
    alive: surface.alive,
    warn: (message) => console.warn('[mateu] flow:', message),
    fail: (_code, message) => {
      console.warn('[mateu] flow:', message);
      surface.notify('These steps stopped: the way they are defined has a mistake.');
    },
  };
  return runFlow(flow, host, { id: actionId });
}
