import {
  installNewTabTracker, isPlainClick, middleClickAsClick, MIDDLE_BUTTON, navigationWantsNewTab, newTabIntentOfInput,
  openInNewTab, wantsNewTab, type ClickLike,
} from '../../monorepo/libs/mateu/src/mateu/ui/infra/ui/newTab.ts' // relative: node's test runner reads it too
import { viewRecordPath } from '../../monorepo/libs/mateu/src/mateu/ui/infra/ui/recordLink.ts'
import { locationOfRoute } from './pageConfig.ts'

/**
 * "Open in a new tab / window" on the React renderers (Primer, UI5, SLDS) — the rule is libs/mateu's
 * newTab.ts (re-exported here, never forked; conformance/client/new-tab-gestures.json): every
 * NAVIGATION is a real anchor whose href is the URL the shell would put in the address bar (a plain
 * click stays in the app, anything else is the browser's), and an ACTION answered with a NavigateTo
 * opens that destination in a new tab when the click that ran it asked for one.
 *
 * What this file adds is the React side: the hrefs (the page's route base, set once by useMateuApp),
 * one click rule for every kit (a real anchor, a kit component that cannot be one, a keyboard
 * press), the listing rows' Ctrl/⌘- and middle click, a middle click on a route button, and how
 * the intent of an action's click reaches the NavigateTo of its answer.
 */
export * from '../../monorepo/libs/mateu/src/mateu/ui/infra/ui/newTab.ts'

// ── hrefs ────────────────────────────────────────────────────────────────────────────────────────

let routeBase = ''

/** Where the routes live in the address bar (pageConfig routeBaseOfPage): useMateuApp sets it. */
export function setRouteBase(base: string | null | undefined): void {
  routeBase = base ?? ''
}

/** What a navigation keeps of the query: only the dev server's `?baseUrl=` (useMateuApp carriedQuery). */
function carriedQuery(): string {
  if (!import.meta.env?.DEV || typeof window === 'undefined') return ''
  const base = new URLSearchParams(window.location.search).get('baseUrl')
  return base ? `?baseUrl=${encodeURIComponent(base)}` : ''
}

/** The address a navigation to this mount-relative route writes (what useMateuApp's `go` pushes). */
export function appHref(route: string | null | undefined): string {
  return locationOfRoute(route ?? '', routeBase) + carriedQuery()
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i

/**
 * A link the wire names (a breadcrumb's, a record link's, a crumb's route): a whole http(s) URL as it
 * is, a route of the app under the mount (`orders/5`, `/orders/5`), anything else (`javascript:`,
 * `mailto:`, a protocol-relative or a bare fragment) none — the control keeps its click.
 */
export function linkHref(link: unknown): string | undefined {
  const value = typeof link === 'string' ? link.trim() : ''
  if (!value || value.startsWith('#')) return undefined
  if (/^https?:\/\//i.test(value)) return value
  if (SCHEME.test(value) || value.startsWith('//')) return undefined
  return appHref(value)
}

/** The part of a menu entry its href reads (MenuOptionDto). */
export interface LinkableEntry {
  route?: string | null
  actionId?: string | null
  disabled?: boolean
  separator?: boolean
}

/**
 * The href of a menu entry that navigates (shell/menu.ts `useMenuActivation`'s last branch): its
 * route under the mount. None for an action entry, a disabled one, a separator or one with no route.
 */
export function menuEntryHref(item: LinkableEntry | null | undefined): string | undefined {
  if (!item || item.disabled || item.separator) return undefined
  if (item.actionId && !item.route) return undefined
  if (typeof item.route !== 'string') return undefined
  return appHref(item.route)
}

/** What pressing a row does (RN core/rowOpen.ts RowPress), as far as an href goes. */
export type RowPressLike = { kind: 'route'; route: string } | { kind: 'url'; url: string } | { kind: 'action'; actionId: string }

/** A row's href when it opens by route (rowRoute) or by a whole http(s) URL; none when it runs an action. */
export function rowPressHref(press: RowPressLike | null | undefined): string | undefined {
  if (!press) return undefined
  if (press.kind === 'route') return appHref(press.route)
  if (press.kind === 'url') return /^https?:\/\//i.test(press.url) ? press.url : undefined
  return undefined
}

/** The server-side component a listing belongs to: what says whether its rows open a record page. */
export interface ListingOwner {
  triggers?: ReadonlyArray<{ eventName?: string | null } | null | undefined> | null
  route?: string | null
  /** The listing's id field when its state names none (`idFieldForRow`): {@link identifierFieldOf}. */
  idField?: string
}

/**
 * The listing's id field as libs/mateu's mateu-table-crud infers it (identifierFieldName): the column
 * marked `identifier`, else the column whose id is `id`. The server no longer sends `idFieldForRow`.
 */
export function identifierFieldOf(columns: ReadonlyArray<{ id?: unknown; identifier?: unknown; metadata?: unknown } | null | undefined>): string | undefined {
  const idOf = (c: { id?: unknown; metadata?: unknown }) => {
    const meta = (c.metadata ?? {}) as Record<string, unknown>
    const id = c.id ?? meta['id']
    return typeof id === 'string' && id ? id : undefined
  }
  const marked = (c: { identifier?: unknown; metadata?: unknown }) => c.identifier === true || ((c.metadata ?? {}) as Record<string, unknown>)['identifier'] === true
  const cols = columns.filter((c): c is NonNullable<typeof c> => !!c)
  const identifier = cols.find(marked)
  if (identifier && idOf(identifier)) return idOf(identifier)
  return cols.some((c) => idOf(c) === 'id') ? 'id' : undefined
}

/**
 * The record a CRUD row's `view` action lands on, as the server's CrudNavigationAdjuster computes it
 * (libs/mateu recordLink.ts viewRecordPath — the listing's route + '/' + the row's `idFieldForRow`):
 * none when the CRUD edits in a drawer, the listing is embedded, the row does not open or has no id.
 * Only for a listing that IS the screen — the caller checks that.
 */
export function crudViewHref(listingRoute: string | null | undefined, state: Record<string, unknown> | null | undefined,
  row: Record<string, unknown> | null | undefined, owner: ListingOwner = {}): string | undefined {
  const path = viewRecordPath({ path: String(listingRoute ?? ''), row, state: state ?? undefined, triggers: owner.triggers, route: owner.route, idField: owner.idField })
  return path === undefined ? undefined : appHref(path)
}

// ── one click rule for every kit ─────────────────────────────────────────────────────────────────

/** A click as the kits hand it over: a DOM / React mouse event, a UI5 custom event (modifiers in `detail`), a key press. */
export interface NavigationEvent extends ClickLike {
  type?: string
  detail?: unknown
  currentTarget?: unknown
  target?: unknown
  preventDefault?: () => void
  /** Set by a kit whose control is an anchor the browser follows itself (a ui5-link's shadow `<a>`). */
  mateuAnchor?: boolean
}

/** The modifiers and button of a click; a UI5 component's custom event carries them in `detail`. */
function clickOf(e: NavigationEvent): ClickLike | null {
  if (typeof e.button === 'number') return e
  const d = e.detail
  if (d && typeof d === 'object' && ('ctrlKey' in d || 'metaKey' in d || 'shiftKey' in d)) {
    const k = d as ClickLike
    return { button: 0, ctrlKey: !!k.ctrlKey, metaKey: !!k.metaKey, shiftKey: !!k.shiftKey, altKey: !!k.altKey }
  }
  return null
}

interface Closest { closest?: (selector: string) => unknown }

/** Whether the click landed on an anchor the browser follows (an `<a href>`, or a kit's own). */
function onAnchor(e: NavigationEvent): boolean {
  if (e.mateuAnchor) return true
  for (const el of [e.currentTarget, e.target]) {
    const c = el as Closest | null | undefined
    if (c && typeof c.closest === 'function' && c.closest('a[href]')) return true
  }
  return false
}

/**
 * What a click on a NAVIGATION does, whatever draws it:
 *  - a plain click (or a key press, or a click with no event at all) → `preventDefault()` + the
 *    app's own navigation (`navigate`);
 *  - a modified / middle click on a real anchor → the browser's (nothing here) — unless something
 *    already prevented its default (then the tab is opened here, or nothing would happen);
 *  - a modified click on a control that cannot be an anchor (a ui5 tab, a card) → Ctrl/⌘ or Shift
 *    opens the href in a new tab here; the secondary button and Alt do nothing;
 *  - a custom event with no modifiers of its own (a ui5 tab-select) → the new-tab intent of the
 *    click that caused it (installNewTabTracker).
 * With no href (an action entry) every click navigates — an action's click intent travels on its own.
 */
export function followNavigation(e: NavigationEvent | null | undefined, href: string | undefined, navigate: () => void): 'app' | 'browser' | 'newTab' {
  if (href && e) {
    const click = clickOf(e)
    if (click) {
      const plain = isPlainClick({ ...click, defaultPrevented: false })
      if (!plain) {
        if (onAnchor(e) && !e.defaultPrevented) return 'browser'
        if ((click.button ?? 0) !== 0 && (click.button ?? 0) !== MIDDLE_BUTTON) return 'browser'
        if (click.altKey) return 'browser'
        e.preventDefault?.()
        return openInNewTab(href) ? 'newTab' : 'browser'
      }
    } else if (!isKeyPress(e) && newTabIntentOfInput()) {
      return openInNewTab(href) ? 'newTab' : 'browser'
    }
  }
  e?.preventDefault?.()
  navigate()
  return 'app'
}

const isKeyPress = (e: NavigationEvent) => typeof e.type === 'string' && e.type.startsWith('key')

/** The props of an anchor that navigates in the app: `href` (or `#` when it has none) and its click. */
export function appLinkProps(href: string | undefined, navigate: () => void): { href: string; onClick: (e: NavigationEvent) => void } {
  return { href: href ?? '#', onClick: (e) => { followNavigation(e, href, navigate) } }
}

// ── listing rows ─────────────────────────────────────────────────────────────────────────────────

/** Marks the anchor of a row that opens it (cells.tsx), its value the row's href: for a Ctrl/⌘- or middle click elsewhere on the row. */
export const ROW_LINK_ATTRIBUTE = 'data-mateu-row-link'
const ROW = 'tr, [role="row"], ui5-table-row, .mateu-listing-card'
/** What has a press of its own inside a row: a click there is never the row's. */
const INTERACTIVE = [
  'a[href]', 'button', 'input', 'select', 'textarea', 'label', 'summary', '[contenteditable="true"]',
  '[role="button"]', '[role="checkbox"]', '[role="menuitem"]', '[role="link"]', '[role="switch"]', '[role="combobox"]',
  'ui5-button', 'ui5-link', 'ui5-checkbox', 'ui5-input', 'ui5-select', 'ui5-combobox', 'ui5-switch',
].join(', ')

interface RowElement {
  closest?: (selector: string) => RowElement | null
  querySelector?: (selector: string) => { getAttribute: (name: string) => string | null } | null
}

/** The href of the row a click landed on, when it landed on no control of its own and the row opens. */
export function rowHrefAt(target: unknown): string | undefined {
  const el = target as RowElement | null | undefined
  if (!el || typeof el.closest !== 'function') return undefined
  if (el.closest(INTERACTIVE)) return undefined
  const row = el.closest(ROW)
  const link = row?.querySelector?.(`[${ROW_LINK_ATTRIBUTE}]`)
  return link?.getAttribute(ROW_LINK_ATTRIBUTE) || undefined
}

/**
 * The same through the event's composed path (a click inside a web component's shadow DOM — a
 * ui5-table-row's own selection checkbox — is retargeted to the row: its path still says it was a control).
 */
export function rowHrefOnPath(path: unknown[]): string | undefined {
  for (const node of path) {
    const el = node as RowElement & { matches?: (selector: string) => boolean }
    if (!el || typeof el.matches !== 'function') continue
    if (el.matches(INTERACTIVE)) return undefined
    if (el.matches(ROW)) return el.querySelector?.(`[${ROW_LINK_ATTRIBUTE}]`)?.getAttribute(ROW_LINK_ATTRIBUTE) || undefined
  }
  return undefined
}

interface RowClick extends ClickLike {
  target?: unknown
  nativeEvent?: { composedPath?: () => unknown[] }
  preventDefault: () => void
  stopPropagation: () => void
}

/**
 * Put on the element around a listing's rows (any layout, any kit's table): a Ctrl/⌘-click or a
 * middle click on a navigable row, away from its own controls, opens the row's href in a new tab —
 * in the CAPTURE phase, so the table's own row press (a plain one) never hears it. A plain click,
 * selection and the keyboard are left as they are.
 */
export function rowNewTabHandlers(): { onClickCapture: (e: RowClick) => void; onAuxClick: (e: RowClick) => void } {
  const open = (e: RowClick) => {
    const path = e.nativeEvent?.composedPath?.()
    const href = path && path.length ? rowHrefOnPath(path) : rowHrefAt(e.target)
    if (!href) return
    e.preventDefault()
    e.stopPropagation()
    openInNewTab(href)
  }
  return {
    onClickCapture: (e) => { if ((e.button ?? 0) === 0 && wantsNewTab(e)) open(e) },
    onAuxClick: (e) => { if (e.button === MIDDLE_BUTTON) open(e) },
  }
}

// ── actions ──────────────────────────────────────────────────────────────────────────────────────

/**
 * A middle click on a button that NAVIGATES (a button with a resolved `route` — useButtonPress sends
 * it through the shell's `go`) runs it like a click, with the new-tab intent: libs/mateu's
 * middleClickAsClick, for the button's `onAuxClick`. Only there — a middle click on a plain server
 * action (Approve, Delete…) keeps doing nothing, as on the Vaadin renderer.
 */
export function routeButtonAuxClick(e: { button?: number; defaultPrevented?: boolean; currentTarget?: unknown; preventDefault?: () => void }): void {
  middleClickAsClick(e as unknown as MouseEvent)
}

/** The tracker of the user's last click, once per page (a Ctrl/⌘-click on an action carries its intent). */
export function installNewTabGestures(doc?: Pick<Document, 'addEventListener'>): void {
  installNewTabTracker(doc)
}

/**
 * How long after an answer asking for a new tab its NavigateTo may still arrive at the shell's
 * navigation, in ms: the controller applies the answer right after the request resolves.
 */
export const ARMED_NAVIGATION_MS = 3000

let armedUntil = 0
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/** An answer whose request carried the new-tab intent holds a NavigateTo: the next navigation opens a new tab. */
export function armNewTabNavigation(at: number = now()): void {
  armedUntil = at + ARMED_NAVIGATION_MS
}

/**
 * Whether the navigation happening now opens a new tab — read (and the arm spent) by the shell's
 * one navigation (useMateuApp `go`): an armed answer's NavigateTo, else libs/mateu's
 * navigationWantsNewTab (inside withNewTabIntent, that request's intent; outside, a client-side
 * route run straight from a Ctrl/⌘- or middle click).
 */
export function navigationOpensNewTab(at: number = now()): boolean {
  const armed = armedUntil > 0 && at <= armedUntil
  armedUntil = 0
  return armed || navigationWantsNewTab()
}

/** Test hook: forget an armed navigation. */
export function resetNewTabNavigation(): void {
  armedUntil = 0
}

/** Whether a server answer navigates away (a NavigateTo among its commands). */
export function answerNavigates(answer: unknown): boolean {
  const commands = (answer as { commands?: unknown } | null | undefined)?.commands
  return Array.isArray(commands) && commands.some((c) => (c as { type?: unknown } | null)?.type === 'NavigateTo')
}

interface ActionRequest { background?: boolean; silentReauth?: boolean }
interface ActionApi {
  runAction: (params: never) => Promise<unknown>
  runActionStream?: (params: never, onIncrement: (increment: unknown) => void, signal?: AbortSignal) => Promise<void>
}
const CARRIES = '__mateuCarriesNewTab'

/**
 * The per-request new-tab flag: each action request notes, when it is SENT, whether the user's click
 * asked for a new tab (newTabIntentOfInput — the click that ran it, within its window); when its
 * answer holds a NavigateTo, the shell's next navigation opens a new tab. A background request (a
 * poll, the offline queue's sends) never carries it. Wrapped once per api client.
 */
export function carryNewTabIntent(api: ActionApi | null | undefined): void {
  if (!api || (api as unknown as Record<string, unknown>)[CARRIES]) return
  ;(api as unknown as Record<string, unknown>)[CARRIES] = true
  const intentOf = (params: unknown) => {
    const p = (params ?? {}) as ActionRequest
    return !p.background && !p.silentReauth && newTabIntentOfInput()
  }
  const run = api.runAction.bind(api)
  api.runAction = (async (params: never) => {
    const newTab = intentOf(params)
    const answer = await run(params)
    if (newTab && answerNavigates(answer)) armNewTabNavigation()
    return answer
  }) as ActionApi['runAction']
  const stream = api.runActionStream?.bind(api)
  if (stream) {
    api.runActionStream = ((params: never, onIncrement: (increment: unknown) => void, signal?: AbortSignal) => {
      const newTab = intentOf(params)
      return stream(params, (increment) => {
        if (newTab && answerNavigates(increment)) armNewTabNavigation()
        onIncrement(increment)
      }, signal)
    }) as ActionApi['runActionStream']
  }
}
