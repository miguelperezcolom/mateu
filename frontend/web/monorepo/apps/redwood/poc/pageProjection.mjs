import {
  wizardForwardOf, welcomeOf, welcomeKeyOf, welcomeLookOf, generalOverviewOf, itemOverviewOf, dashboardOf, todoListOf, fieldListOf,
  formSectionsOf, actionsOf, islandContentOf, mergeNestedContent, entityHeaderOf, hostContentOf,
  primaryToolbarButton, backToolbarButton, isSectionButton, sectionTabsOf, pageSubtitleOf, pageKpisOf, pageStyleOf, recordFrameOf, recordBodyStyleOf, resolvedPageWidthOf, findByType, ojIconOrGenericOf,
  pageSwitcherOf, pageHeaderNodeOf, pageHeaderExtrasOf, headerTimestampOf, contextualInfoOf, factActionsJsonOf,
  drawerOverlayOf, dialogOverlayOf, dataManagementPageOf, collectionDetailPageOf, itemOverviewPageHeaderOf,
  templatedCollectionDetailOf, templatedMultimediaOf, templatedGuidedProcessOf, templatedHeroSearchOf, withFormActions,
  templatedMessageOf, selectedRowsOf, isEditButton,
} from './reduceContexts.mjs'
import { parentCrumb } from './breadcrumbs.mjs'
import { currentRoutePathOf, urlOfRoute } from './mount.mjs'
import { automaticPeerNavOf, recordShown } from './collectionMemory.mjs'
import { chromeText } from './i18n.mjs'
import { noteLevelVisit, withLevelSwitchers } from './levelSwitcherPanel.mjs'
import { withoutOverlays } from './shellFlows.mjs'
import { actionState, ruleHoldsFor } from './actionTree.mjs'

// THE PAGE PROJECTION — what the two big page chains (shell onMateuNavigate: a navigation;
// content runMateuAction: an action's answer) assign to the VB variables once the registry is
// reduced. Both chains used to carry their own inline copy of it (~300 lines each, already
// drifting apart); the pure parts live here now, tested in Node, and the chains are thin adapters
// that do the I/O (loads, component refreshes, toasts) and assign what these return. Every function
// takes plain values and returns the values to assign — no VB, no DOM.

// ── assigning only what changed ──────────────────────────────────────────────────────────────
//
// The chains assign every page variable after every answer, and VB repaints whatever is assigned a new
// object — even with the same content. A status poll (the process page's `refresh`, every 2 s) re-stamped
// the whole page each round, ~700 DOM nodes, with nothing changed: it flickered and lost the scroll and
// the focus. The web renderer only re-renders what changed; here a value equal to the one there is not
// assigned at all.

const isPlain = (v) => {
  if (v === null || typeof v !== 'object') return false
  if (Array.isArray(v)) return true
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

/** Whether `b`, a projected value, is the same data as `a`, what the variable holds: primitives by value,
 *  arrays and plain objects deeply; anything else (a data provider, a converter, a function) only if it is
 *  the same one. A key only `a` has, set to false (Spectra's header writes `disabled: false` into the
 *  actions it is given), or a key set to undefined, is no difference. */
export function sameProjectedValue(a, b) {
  if (a === b) return true
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b)
  if (!isPlain(a) || !isPlain(b)) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!sameProjectedValue(a[i], b[i])) return false
    return true
  }
  const has = Object.prototype.hasOwnProperty
  for (const k of Object.keys(a)) {
    if (has.call(b, k) ? !sameProjectedValue(a[k], b[k]) : (a[k] !== false && a[k] !== undefined)) return false
  }
  for (const k of Object.keys(b)) if (!has.call(a, k) && b[k] !== undefined) return false
  return true
}

/** `target` (the VB variables) for a projection: an assignment of a value equal to the one there
 *  is skipped, so nothing bound to it repaints. Reads go straight through. */
export function changedOnly(target) {
  return new Proxy(target, {
    set(t, key, value) {
      if (!sameProjectedValue(t[key], value)) t[key] = value
      return true
    },
  })
}

/** The projection of a whole page, assigned ONCE: the chain sets a variable more than once on its way (the
 *  form's sections from the summary, then none when rich blocks paint the body) and each pass repainted.
 *  `vars` keeps what is set and reads it back; `commit()` assigns to `target` what differs from it, and
 *  returns the names it assigned. */
export function stagedVariables(target) {
  const staged = new Map()
  const vars = new Proxy(target, {
    get: (t, key) => (staged.has(key) ? staged.get(key) : t[key]),
    set: (t, key, value) => { staged.set(key, value); return true },
  })
  const commit = () => {
    const assigned = new Set()
    for (const [key, value] of staged) {
      if (!sameProjectedValue(target[key], value)) { target[key] = value; assigned.add(key) }
    }
    staged.clear()
    return assigned
  }
  return { vars, commit }
}

/** The generic form steps aside (an archetype, rich content or the not-found page paints the body). */
export const noGenericFormVars = () => ({ mateuFormMetadata: null, mateuFormFieldsList: [], mateuFormSections: [], mateuFormActions: [] })

/** The collection header of a listing: its toolbar's first button is the primary action, the
 *  rest its secondary actions. */
/** What an empty overlay variable looks like (the templates read its fields unconditionally). */
export const EMPTY_OVERLAY = { title: '', fields: [], sections: [], actions: [], blocks: [], texts: [], state: {},
  // the drawer panel's Spectra template (tree.mjs spectraDrawerOf): none while nothing is open
  sp: { template: '', edge: 'end', modality: 'modal', autoDismiss: 'focus-loss', footerActions: [] } }

/**
 * The overlay variables after an increment: the DRAWER panel shows the top-most drawer of the stack
 * and the MODAL the dialog on top of it — two variables, so a Dialog opened over a Drawer leaves the
 * drawer where it is (it used to close, and nothing reopened it after the dialog's CloseModal).
 * `picker` (searchPickerOf): a @Searchable selector has its own dialog, and a listing shown INSIDE
 * the drawer (picker.inDrawer) keeps the drawer open.
 */
export function overlayVarsOf(reg, picker = null) {
  const drawer = drawerOverlayOf(reg)
  const dialog = dialogOverlayOf(reg)
  return {
    drawer: drawer || EMPTY_OVERLAY,
    dialog: dialog || EMPTY_OVERLAY,
    drawerOpen: !!drawer && !(picker && !picker.inDrawer),
    modal: !!dialog && !picker,
  }
}

/** Whether the DRAWER on screen is another one (opened, closed, replaced) — the drawer's draft and
 *  its Spectra template state start over. A Dialog stacked over it is not a new drawer: resetting on
 *  any change of the stack's top lost what was typed in a drawer the moment a nested dialog opened. */
export function drawerChangedBetween(before, reg) {
  const id = (r) => { const d = drawerOverlayOf(r); return d ? d.id : null }
  return id(before) !== id(reg)
}

/**
 * The overlays after an action of a SURFACE of the content (an inline island, a MicroFrontend —
 * runMateuSurfaceAction): a Dialog / Drawer it returned is pushed on the registry's stack like a
 * page action's, and has to be painted the same way (overlayVarsOf). `changed`: there is something
 * to (re)paint — an overlay opened, closed or refreshed.
 */
export function surfaceOverlayVarsOf(before, reg) {
  const stackOf = (r) => ((r && r.stack) || []).join('|')
  const vars = overlayVarsOf(reg, null)
  const changed = stackOf(before) !== stackOf(reg) || ((reg && reg.stack) || []).length > 0
  return { ...vars, changed }
}

/**
 * The application variables of a navigation that closes every open overlay (onMateuNavigate): the
 * registry without them, the drawer panel shut and both overlay projections empty.
 */
export function overlaysClosedVarsOf(reg) {
  const next = withoutOverlays(reg)
  const vars = overlayVarsOf(next, null)
  return { mateuRegistry: next, mateuDrawerOpen: false, mateuDrawer: vars.drawer, mateuDialog: vars.dialog }
}

export function listHeaderVarsOf(listingSummary, selection = null) {
  const toolbar = listingSummary ? listingSummary.toolbar : []
  const required = (listingSummary && listingSummary.selectionRequired) || []
  const primaryToolbar = toolbar.length ? toolbar[0] : null
  // a DISABLED button (CrudDisplay New/Delete: Toggle.disabled) is shown but inert: oj-sp's
  // display 'disabled'. An action that needs rows (Delete, a @ListToolbarButton…) is ALSO disabled
  // while nothing is checked — as Spectra's collection actions are — and comes on with the first
  // checked row (listSecondaryForSelection, from the selection chain)
  return {
    // the primary too: an action that needs rows (rowsSelectedRequired) is off until one is checked
    mateuListPrimary: primaryToolbar
      ? listPrimaryForSelection({ label: primaryToolbar.label,
        ...(primaryToolbar.disabled ? { inert: true } : {}),
        ...((primaryToolbar.rowsSelectedRequired || required.indexOf(primaryToolbar.actionId) >= 0) ? { needsSelection: true } : {}),
        ...(primaryToolbar.rule ? { rule: primaryToolbar.rule, ruleScope: primaryToolbar.ruleScope } : {}) }, selection)
      : { label: '', display: 'off' },
    mateuListPrimaryId: primaryToolbar ? primaryToolbar.actionId : '',
    // a primary that NAVIGATES (a RouteLink button): listPrimary goes there instead of running the id
    mateuListPrimaryRoute: primaryToolbar && primaryToolbar.route ? primaryToolbar.route : '',
    mateuListSecondary: listSecondaryForSelection(toolbar.slice(1).map((b) => ({
      id: b.actionId, value: b.actionId, label: b.label,
      ...(b.disabled ? { inert: true } : {}),
      ...((b.rowsSelectedRequired || required.indexOf(b.actionId) >= 0) ? { needsSelection: true } : {}),
      // an enabledWhen (actionTree.mjs) is re-read with the selected rows
      ...(b.rule ? { rule: b.rule, ruleScope: b.ruleScope } : {}),
    })), selection),
  }
}

/** Whether a listing selection (selectionOfKeySet) holds at least one row. */
export function hasSelectedRows(selection) {
  return !!selection && (selection.all || (selection.keys || []).length > 0)
}

/** The listing header's primary action for a selection (the same rule as the secondary ones). */
export function listPrimaryForSelection(primary, selection, rows) {
  if (!primary || primary.display === 'off') return primary
  return withSelectionDisplay(primary, hasSelectedRows(selection), selectedRowsOf(rows || [], selection))
}

/**
 * An action of the listing header for the checked rows: disabled when it is inert, needs rows and
 * none is checked, or its enabledWhen does not hold — then with its `reason` (the rule's
 * disabledReason, else "select some rows"), which Spectra's action objects cannot show:
 * a11y.mjs installActionReasons gives it to the drawn button as its description and tooltip.
 */
function withSelectionDisplay(item, any, picked) {
  const { display, reason, ...rest } = item
  if (item.inert) return { ...rest, display: 'disabled' }
  if (item.needsSelection && !any) return { ...rest, display: 'disabled', reason: chromeText('selectRowsFirst') }
  if (!ruleHoldsFor(item, picked)) {
    const why = actionState(item.rule, { ...(item.ruleScope || {}), selection: picked }).reason
    return { ...rest, display: 'disabled', ...(why ? { reason: why } : {}) }
  }
  return rest
}

/** The listing header's secondary actions with their `display` for a selection: an inert one is
 *  always disabled, one that needs rows is disabled until a row is checked, one with an enabledWhen
 *  (`selectionCount == 1`, `selection[0].status === 'OPEN'`…) while it does not hold for the
 *  checked `rows` (actionTree.mjs ruleHoldsFor). */
export function listSecondaryForSelection(items, selection, rows) {
  const any = hasSelectedRows(selection)
  const picked = selectedRowsOf(rows || [], selection)
  return (items || []).map((item) => withSelectionDisplay(item, any, picked))
}

/**
 * The guided process' footer: the forward button (the wizard's own, else the first action that is
 * not "back"), its primary label, and the step shown. A wizard's form actions are none (back = a
 * click on the rail, forward = Continue). `shownStep`: the navigation enters through the overview
 * (''), an action answer keeps the wizard's current step.
 */
export function wizardVarsOf(host, wizardProjection, summaryActions, { keepStep = false } = {}) {
  if (!wizardProjection) {
    return { mateuWizardForwardId: '', mateuWizardPrimary: { label: '', disabled: true }, mateuWizardShownStep: '' }
  }
  const forward = wizardForwardOf(host) || (summaryActions || []).find((a) => a.actionId !== 'back')
  return {
    mateuWizardForwardId: forward ? forward.actionId : '',
    mateuFormActions: [],
    // never null: the component reads primaryAction.label unconditionally
    mateuWizardPrimary: forward ? { label: forward.label, disabled: false } : { label: chromeText('done'), disabled: true },
    mateuWizardShownStep: keepStep ? (wizardProjection.currentStep || '') : '',
  }
}

/**
 * The composed archetypes (welcome / general overview / item overview). The welcome hero's look
 * is the page's own (welcomeLookOf: its declared tone, else a stable hash of its identity), so it
 * is the same on every visit and while one stays on it.
 */
export function archetypeVarsOf(host) {
  const gp = templatedGuidedProcessOf(host)
  const welcome = welcomeOf(host)
  const overview = generalOverviewOf(host)
  const item = itemOverviewOf(host)
  // the Dashboard archetype → oj-sp-dashboard-landing-page (its own header, kpi slot, panels)
  const dashboard = welcome || overview || item ? null : dashboardOf(host)
  // the TodoList archetype → oj-sp-task-organizer-page (its header + the queue in its slot)
  const todo = welcome || overview || item || dashboard ? null : todoListOf(host)
  // Spectra page templates with slots (core/spPages.mjs): DataManagement / GanttPage →
  // oj-sp-data-management-page, CollectionDetail → oj-sp-collection-detail-page
  const dm = welcome || overview || item || dashboard || todo ? null : dataManagementPageOf(host)
  const cd = welcome || overview || item || dashboard || todo || dm ? null
    : (templatedCollectionDetailOf(host) || collectionDetailPageOf(host, { title: pageTitleOf(host) }))
  const vars = {
    mateuDashboard: dashboard,
    mateuTodo: todo,
    mateuDm: dm,
    mateuCd: cd,
    // the ItemOverview archetype on oj-sp-item-overview-page: its oj-sp-item-overview's title/badge
    mateuItemOvHeader: item ? itemOverviewPageHeaderOf(host, item) : null,
    mateuWelcomeTrendItems: welcome && welcome.trend ? welcome.trend.items : [],
    mateuWelcome: welcome,
    mateuOverview: overview,
    mateuOverviewOptions: overview ? overview.switcherOptions : [],
    mateuItemOv: item,
    // the Multimedia content page's banner (oj-sp-header-welcome-banner over the host content)
    mateuMmc: templatedMultimediaOf(host),
    // a YAML Hero search page (oj-sp-hero-search-page: its hero, the listing in its slots)
    mateuHs: templatedHeroSearchOf(host),
    // a YAML Message page (one card over the illustrated background, no chrome): composed
    mateuMsg: templatedMessageOf(host),
    // a YAML Guided process (oj-sp-guided-process) and its first step
    mateuGp: gp,
    mateuGpCurrent: gp && gp.steps.length ? gp.steps[0].id : '',
    // the ATOMS of the selected tab (not only its texts): the first, or the one marked open
    // (a template page whose main slot is not one tab bar: that slot's atoms)
    mateuItemTabTexts: item && item.tabs.length ? (item.tabs.find((t) => t.id === item.selectedTab) || item.tabs[0]).items : ((item && item.mainItems) || []),
  }
  if (welcome) {
    const look = welcomeLookOf(welcomeKeyOf(host), welcome.tone)
    vars.mateuWelcomeKey = look.key
    vars.mateuWelcomeTheme = look.theme
    vars.mateuWelcomeIlluBg = look.illuBg
    vars.mateuWelcomeIllu = look.illu
    vars.mateuWelcomeThemedImage = look.themedImage || 'none'
  }
  // spPage: a page template that brings its own header and owns the page (the chains suppress the VB
  // header and the generic form for it, like the dashboard/todo branches)
  return { vars, welcome, overview, item, dashboard, todo, dm, cd, spPage: !!(dm || cd || item) }
}

/** Whether a YAML page template paints the page header itself (a multimedia content page's banner,
 *  a guided process, a hero search): the VB header stands aside, as for the composed archetypes. */
export function templateOwnsHeader(archetypes) {
  const v = (archetypes && archetypes.vars) || {}
  return !!(v.mateuMmc || v.mateuGp || v.mateuHs || v.mateuMsg)
}

/**
 * The host content to paint for a page, given its archetypes: none for a guided process (it paints
 * its steps itself), the bare blocks for a multimedia content page (its actions are the banner's calls
 * to action: no form action row), else the blocks with the form's action row (withFormActions).
 * Shared by onMateuNavigate and runMateuAction, so a re-render after an action paints the same.
 */
export function templateHostContentOf(archetypes, hostBlocks, actions, tree) {
  const v = (archetypes && archetypes.vars) || {}
  if (v.mateuGp) return []
  if (v.mateuMmc) return hostBlocks || []
  // a message page: the card's body, then its actions and footer links (its own blocks, no form row)
  if (v.mateuMsg) return v.mateuMsg.content || []
  return withFormActions(hostBlocks, actions, { tree }) || []
}

/** The Page node's title ('' without one). */
function pageTitleOf(host) {
  const page = host && host.tree ? findByType(host.tree, 'Page') : null
  return (page && page.metadata && page.metadata.title) || ''
}

/** The island (an embedded mediator) projected: its fields, sections, actions and content; null
 *  without one. The nested island's atoms are MERGED into its content (they flow through
 *  $current — reading application variables in deep templates does not re-bind). */
export function islandVarsOf(islandCtx, nestedBlocks) {
  if (!islandCtx) return null
  const island = {
    fields: fieldListOf(islandCtx.tree, islandCtx.state, islandCtx.data),
    sections: formSectionsOf(islandCtx.tree, islandCtx.state, islandCtx.data),
    actions: actionsOf(islandCtx.tree),
    content: islandContentOf(islandCtx),
  }
  return nestedBlocks ? { ...island, content: mergeNestedContent(island.content, nestedBlocks) } : island
}
/** The nested island's own variable: its atoms flattened, or null. */
export function nestedVarOf(nestedBlocks) {
  return nestedBlocks ? { atoms: nestedBlocks.reduce((out, b) => out.concat(b.items), []) } : null
}

/**
 * Which branch paints the host's body: `hostBlocks` (the generic content, null when another
 * branch — a listing, an archetype, the queue, a foldout, a wizard — owns the page) and the
 * EntityHeader the screen header takes (kept on a foldout: the 360 keeps its guest in the band).
 */
export function hostContentPlanOf(host, { islandRawBlocks, title, activeTabs, wizard, listing, welcome, overview, item, queue, foldout }) {
  // the dashboard branch (oj-sp-dashboard-landing-page) owns the page like the other archetypes
  const dashboard = !wizard && !listing && !welcome && !overview && !item && !queue && !foldout ? dashboardOf(host) : null
  // …and so does the TodoList's task organizer
  const todo = !wizard && !listing && !welcome && !overview && !item && !queue && !foldout && !dashboard ? todoListOf(host) : null
  // …and the Spectra slot templates (data management / gantt page, collection detail)
  const spPage = !wizard && !listing && !welcome && !overview && !item && !queue && !foldout && !dashboard && !todo
    ? (dataManagementPageOf(host) || templatedCollectionDetailOf(host) || collectionDetailPageOf(host, { title: pageTitleOf(host) })) : null
  const noOtherBranch = !listing && !welcome && !overview && !item && !queue && !foldout && !dashboard && !todo && !spPage
  const hostEntity = (!wizard && (noOtherBranch || foldout)) ? entityHeaderOf(host) : null
  const opts = { title, dropEntityHeader: !!hostEntity }
  if (activeTabs !== undefined) opts.activeTabs = activeTabs
  const hostBlocks = (!wizard && noOtherBranch) ? hostContentOf(host, islandRawBlocks, opts) : null
  return { hostBlocks, hostEntity, noOtherBranch }
}

/** The native GENERAL OVERVIEW page: an entity page with TWO column blocks (the wide one first)
 *  → oj-sp-general-overview-page (main/info slots, integrated header). */
export function generalOverviewPageOf(hostEntity, hostBlocks, { itemOverviewOn = false } = {}) {
  const zoned = (hostBlocks || []).filter((b) => /oj-md-/.test(b.blockClass || ''))
  // the NARROW zone first is the item overview's anatomy, not this one: its main slot would take
  // the narrow key-data column (the host content paints it in its own columns instead)
  const col = (b) => parseInt(((b.blockClass || '').match(/oj-md-(\d+)/) || [])[1] || '0', 10)
  const narrowFirst = zoned.length === 2 && col(zoned[0]) < col(zoned[1])
  const on = !itemOverviewOn && !narrowFirst && !!(hostEntity && (hostBlocks || []).length === 2 && zoned.length === 2)
  const fold = (block) => {
    const items = block.items || []
    const titled = items.length && items[0].isHeading && items[0].isH2
    return {
      title: titled ? items[0].text : '',
      blocks: [{ ...block, blockClass: 'oj-flex-item oj-sm-12', items: titled ? items.slice(1) : items }],
    }
  }
  return on
    ? { on: true, main: fold(zoned[0]), info: fold(zoned[1]) }
    : { on: false, main: { title: '', blocks: [] }, info: { title: '', blocks: [] } }
}

/**
 * The page HEADER (Redwood rule: a VB header always paints it, except the templates that bring
 * their own) and its toolbar: the primary action, the back affordance (goToParent — Redwood has no
 * breadcrumbs: a back button, else the automatic trail's parent), the secondary actions.
 */
/** A declared trail as the header draws it: links (in-app urls) but the last one. Pure. */
export function headerCrumbsOf(breadcrumbs) {
  const list = breadcrumbs || []
  return list.map((c, i) => {
    const last = i === list.length - 1
    const route = !last && c.route ? (c.route.charAt(0) === '/' || /^[a-z]+:/i.test(c.route) ? c.route : '/' + c.route) : ''
    const href = route && !/^[a-z][a-z0-9+.-]*:/i.test(route) ? urlOfRoute(route) : ''
    return { key: String(i), text: c.text, href, hasHref: !!href, noHref: !href, last }
  })
}

/**
 * The page's peer navigation: the one it DECLARES (PeerNavigationSupplier / `peerNav:`), else — a
 * record reached from a remembered collection (collectionMemory.mjs) — the automatic previous / next
 * through that collection's rows, whose routes are markers resolved when pressed (collectionReturn
 * stepSideways). Only a record of a remembered collection has them — a listing page never is one.
 * `route` = the route being shown (mount-relative; the browser's when not given).
 */
export function pagePeerNavOf(host, extras, { listing, route } = {}) {
  const here = route != null && route !== '' ? route
    : (typeof location !== 'undefined' ? currentRoutePathOf(location) : '')
  // a page on screen: a collection it was opened from gets its return armed, a `view` its link —
  // a record that holds a listing of its own too (an order and its lines)
  if (here) recordShown(here)
  if (extras.peerNav || !here) return extras.peerNav || null
  // a record page that holds a listing of its own (a customer and its orders) is still a record of
  // the collection it was opened from; a page that IS a listing is never one (no arrows: null)
  const auto = automaticPeerNavOf(here)
  return auto || null
}

export function pageHeaderOf({ host, hostEntity, summary, hostToolbar, showHeader, pageWidth, gopOn, iopOn = false, listing, route }) {
  const showBand = showHeader && pageWidth !== 'edgeToEdge'
  const showListBand = !!listing && pageWidth !== 'edgeToEdge'
  // a MasterDetailView's sections are tabs under the header (sectionTabs), none of its actions
  const headerActions = hostToolbar.filter((b) => !isSectionButton(b))
  const primaryBtn = primaryToolbarButton(headerActions)
  const backBtn = backToolbarButton(headerActions)
  const parentCrumbNav = backBtn ? undefined : parentCrumb(summary.trail)
  const switcher = pageSwitcherOf(host)
  const baseFacts = hostEntity ? hostEntity.facts : pageKpisOf(host)
  const headerFacts = switcher.fact ? [switcher.fact].concat(baseFacts || []) : (baseFacts || [])
  const extras = pageHeaderExtrasOf(host)
  const declaredTitle = hostEntity ? hostEntity.title : (summary.title || '')
  // a titlePlaceholder stands in only while the title is EMPTY (and is dimmed: it must never read
  // as a real title — the mateu-title-placeholder class)
  const titleIsPlaceholder = !declaredTitle && !!extras.titlePlaceholder
  // oj-sp's header has ONE badge (Redwood's status badge beside the title): the first page badge
  // takes it, the rest follow the subtitle — the same way the EntityHeader's badges do
  const [firstBadge, ...moreBadges] = extras.badges
  // inside a nested app level the tab's own title follows the master's (withinAppLevels)
  const baseSubtitle = hostEntity ? hostEntity.subtitle : (pageSubtitleOf(host) || summary.levelSubtitle || '')
  const peer = pagePeerNavOf(host, extras, { listing, route })
  // oj-sp's timestamp element only takes a DATE (headerTimestampOf); a timestamp that is TEXT ends
  // the subtitle line instead — on the header's own row, scrolling and sticking with it
  const stamp = headerTimestampOf(extras.timestamp)
  // the other badges are chips of their own under the header (moreBadges), not subtitle text
  const subtitle = [baseSubtitle].concat([stamp.text]).filter((t) => t).join(' · ')
  // the server's trail drawn (not a declared one): its record levels get the level switcher's ▾,
  // and a record on screen joins its level's recents
  const drawnLevels = extras.breadcrumbs.length || !(summary.drawnTrail || []).length ? [] : (summary.trailLevels || [])
  noteLevelVisit(summary.trailLevels || [], declaredTitle)
  const switchableCrumbs = withLevelSwitchers(
    headerCrumbsOf(extras.breadcrumbs.length ? extras.breadcrumbs : (summary.drawnTrail || [])), drawnLevels)
  const header = {
    // with an EntityHeader (a record's card) the band stays FIXED on scroll and compacts
    bandClass: hostEntity ? 'oj-bg-neutral-30 oj-sm-padding-10x-bottom mateu-sticky-header' : 'oj-bg-neutral-30 oj-sm-padding-10x-bottom',
    title: titleIsPlaceholder ? extras.titlePlaceholder : declaredTitle,
    titleIsPlaceholder,
    // oj-sp-header-create-edit draws the placeholder itself (pageTitlePlaceholder): the real title
    // and the placeholder travel apart for it
    declaredTitle,
    titlePlaceholder: extras.titlePlaceholder || '',
    headerClass: titleIsPlaceholder ? 'mateu-title-placeholder' : '',
    subtitle,
    // the quiet line ABOVE the title (drawn by the page over the oj-sp header: it has no overline)
    overline: extras.overline,
    // the trail a page DECLARES (BreadcrumbsSupplier), above the header: Spectra has no breadcrumbs
    // component (its go-to-parent stays the parent crumb); the last crumb is where we are
    // …else the server's trail of the levels navigated (summarizeHost: RouteTrail's `_trail`)
    // …each switchable record level with its ▾ (levelSwitcherPanel.mjs)
    crumbs: switchableCrumbs,
    // "last updated": oj-sp's own timestamp element, only ever with a date (else '' — and the
    // text went to the subtitle)
    timestamp: stamp.iso,
    // oj-sp's status badge (null = none)
    badge: firstBadge ? { text: firstBadge.label, status: firstBadge.status } : null,
    moreBadges: moreBadges.map((b, i) => ({ key: String(i), label: b.label, badgeClass: 'oj-badge oj-badge-subtle oj-badge-' + (b.status === 'danger' ? 'danger' : b.status || 'neutral') })),
    // PEER navigation: oj-sp's lateral previous/next item actions. A side without a route is
    // disabled; without a peerNav both stay 'disabled' and the header draws no arrows
    previousItem: peer
      ? { label: peer.prevLabel || chromeText('previousItem'), display: peer.prevRoute ? 'on' : 'disabled' }
      : { label: '', display: 'disabled' },
    nextItem: peer
      ? { label: peer.nextLabel || chromeText('nextItem'), display: peer.nextRoute ? 'on' : 'disabled' }
      : { label: '', display: 'disabled' },
    prevRoute: peer ? peer.prevRoute : '',
    nextRoute: peer ? peer.nextRoute : '',
    // the arrows of a record page whose header is its listing's band (a customer and its orders):
    // the smart-filter-search header has none, so the band draws two buttons, named like Vaadin's
    listPeer: !!peer && !!listing && !!(peer.prevRoute || peer.nextRoute),
    prevName: peer && peer.prevLabel ? chromeText('previousItem') + ': ' + peer.prevLabel : chromeText('previousItem'),
    nextName: peer && peer.nextLabel ? chromeText('nextItem') + ': ' + peer.nextLabel : chromeText('nextItem'),
    // without an EntityHeader, the Page's @KPIs are its facts; oj-sp's contextualInfo takes only
    // {label, value} — a fact's action button rides beside it (factActions, put in by the DOM side)
    facts: contextualInfoOf(headerFacts),
    factActions: factActionsJsonOf(headerFacts),
    // the record/context switcher (pageSwitcherOf): select-object / select-context of the header
    switcher,
    // a CREATE / EDIT page (the toolbar's back affordance is a CANCEL, beside a primary action — a
    // crud's editor or creation form, any form that saves or cancels; not a record's VIEW, whose
    // `cancel-view` is the way back to the list): Spectra's transactional header,
    // oj-sp-header-create-edit — its own Cancel (spCancel → backId) and primary (spPrimaryAction →
    // primaryId) instead of general-overview's «‹ Cancel» link
    createEdit: !!backBtn && !!primaryBtn && /^cancel(-(edit|new|create))?$/.test(String(backBtn.actionId || '')),
    // Spectra's Cancel has a FIXED label (no translation, no display option): the wire's
    // (`cancelLabel()` = «Discard») is put on it by installFactActions (displayDom relabelCancel)
    cancelLabel: backBtn && primaryBtn && /^cancel(-(edit|new|create))?$/.test(String(backBtn.actionId || '')) ? String(backBtn.label || '') : '',
    showBand: showBand && !gopOn && !iopOn,
    showInline: showHeader && !showBand && !gopOn && !iopOn,
    showListBand,
    showListInline: !!listing && !showListBand,
    // a page holding a LISTING (an order with its lines) paints the listing's band, not the general
    // header band: the trail goes there, above the smart filter search — once, never in both bands
    listCrumbs: showListBand && !(showBand && !gopOn && !iopOn)
      ? switchableCrumbs
      : [],
    primary: primaryBtn ? { label: primaryBtn.label, display: primaryBtn.disabled ? 'disabled' : 'on' } : { label: '', display: 'off' },
    primaryId: primaryBtn ? primaryBtn.actionId : '',
    // a primary / back that NAVIGATES (RouteLink button): headerPrimary / headerGoToParent go there
    primaryRoute: primaryBtn && primaryBtn.route ? primaryBtn.route : '',
    backRoute: backBtn && backBtn.route ? backBtn.route : '',
    sectionTabs: sectionTabsOf(hostToolbar),
    secondary: headerActions.filter((b) => b !== primaryBtn && b !== backBtn)
      .map((b) => ({ id: b.actionId, value: b.actionId, label: b.label, ...(b.disabled ? { display: 'disabled' } : {}) })),
    // oj-sp-item-overview has no primary action of its own: its EDIT action (spEdit) is the page's
    // primary when that primary edits; the other actions are buttons in its body (itemOverviewActionsOf)
    itemEdit: primaryBtn && isEditButton(primaryBtn) ? (primaryBtn.disabled ? 'disabled' : 'on') : 'off',
    goToParent: !!backBtn || !!parentCrumbNav,
    backId: backBtn ? backBtn.actionId : (parentCrumbNav ? '__goToParent' : ''),
    parentRoute: !backBtn && parentCrumbNav ? parentCrumbNav.route : '',
    backLabel: backBtn ? backBtn.label : (parentCrumbNav ? parentCrumbNav.text : ''),
    toolbar: hostToolbar,
  }
  // the goToParent's label is "Parent page" by default; the back button names it
  const translations = backBtn ? { goToParent: backBtn.label } : (parentCrumbNav ? { goToParent: parentCrumbNav.text } : {})
  return { header, translations, showBand, showListBand }
}

/** The page toolbar is painted ONCE: when the header paints it, the form's button row drops the
 *  same actions (both projections come from the same metadata.toolbar). */
export function formActionsBesideHeader(formActions, header, hostToolbar) {
  if (!((header.showBand || header.showInline) && hostToolbar.length)) return formActions
  const inHeader = {}
  for (const b of hostToolbar) inHeader[b.actionId] = true
  return (formActions || []).filter((a) => !inHeader[a.actionId])
}

/** Same for the form's action row the rich host content carries (withFormActions): the toolbar
 *  the header paints is not drawn again under the content. A row left empty is dropped. The SAME
 *  array comes back when there is nothing to drop (the chains then leave the variable alone).
 *  Only the row is rebuilt: every other block goes through as it came, because a grid's atom
 *  carries a live data provider (`adp`) that a JSON copy turns into a plain object — oj-table
 *  then throws «Invalid data type» and the table stays empty. The chains pass in the content
 *  they projected, not the VB variable's proxies. */
export function hostContentBesideHeader(blocks, header, hostToolbar) {
  if (!((header.showBand || header.showInline) && hostToolbar.length)) return blocks
  const inHeader = {}
  for (const b of hostToolbar) inHeader[b.actionId] = true
  const rowOf = (block) => block && block.fromFormActions
  const dropsSome = (blocks || []).some((block) => rowOf(block) && (block.items || [])
    .some((atom) => atom && atom.isButtons && (atom.buttons || []).some((b) => inHeader[b.actionId])))
  if (!dropsSome) return blocks
  const out = []
  for (const block of blocks) {
    if (!rowOf(block)) { out.push(block); continue }
    const items = (block.items || []).map((atom) => (atom && atom.isButtons
      ? { ...atom, buttons: (atom.buttons || []).filter((b) => !inHeader[b.actionId]) } : atom))
      .filter((atom) => !(atom && atom.isButtons && !atom.buttons.length))
    if (items.length) out.push({ ...block, items })
  }
  return out
}

/**
 * The page's width anatomy (RDS 1.6): the shell layout, the content box (max width, margins,
 * padding) and the header band's box. Beside the docked navigator a page keeps the width it resolves
 * to, like anywhere else: edge to edge is for canvases, and only when it is asked for (@PageWidth, or
 * @App(pageWidth) for a whole app). The item overview template keeps the page's width (Toolkit 26C: centred, ~96px margins at
 * ≥1536) — it only takes the content container's card surface away. Pages whose header bleeds (welcome, overview, wizard,
 * listing, any VB header) have no padding: each branch brings its gutter. With a header BAND the
 * content overlaps it by 40px (the band peeks out from behind its start).
 */
export function pageWidthOf({ host }) {
  return resolvedPageWidthOf(host)
}
/** The marker the server stamps into a @Compact page's style (StyleConstants.COMPACT). */
export const COMPACT_STYLE_MARKER = '--mateu-compact:1'

/**
 * Whether the page asks for HIGH DENSITY (@Compact): its style carries the compact marker (a
 * page, a form, a crud's detail), or its listing says so (CrudlDto.compact — a @Compact crud or
 * listing). Nested islands are their own pages and are not looked into.
 */
export function pageDensityOf(host) {
  let compact = false
  const isCompactStyle = (style) => typeof style === 'string' && style.replace(/\s+/g, '').indexOf(COMPACT_STYLE_MARKER) >= 0
  const walk = (node, depth) => {
    if (compact || !node || typeof node !== 'object' || depth > 6) return
    const md = node.metadata || {}
    if (isCompactStyle(node.style) || isCompactStyle(md.style) || (md.type === 'Crud' && md.compact === true)) {
      compact = true
      return
    }
    for (const child of node.children || []) {
      if (child && child.type === 'ServerSide') continue
      walk(child, depth + 1)
    }
  }
  walk(host && host.tree, 0)
  if (!compact && host && isCompactStyle(host.style)) compact = true
  return compact ? 'compact' : 'standard'
}

export function pageLayoutOf({ host, drawerNav, iopOn = false, ownsCard = iopOn, bleedingHeader, band }) {
  const pw = pageWidthOf({ host })
  // a record opened from a listing: the header band as wide as the listing's (recordFrameOf)
  const frame = recordFrameOf(host)
  const headerStyle = frame && frame.header !== frame.body ? pageStyleOf({ pageWidth: frame.header }, { drawerNav }) : null
  // …and its body keeps its own width, starting where the header starts (not centred: it would drift
  // away from the header)
  const pageStyle = headerStyle ? recordBodyStyleOf(frame, { drawerNav }) : pageStyleOf(host, { drawerNav })
  const out = {
    // (the shell places its floating button by it, and its fixed column ignores the docked navigator)
    mateuShellPageLayout: drawerNav ? 'edgeToEdge' : pw === 'fixed' ? 'fixedWidth' : pw,
    mateuPageMaxWidth: pageStyle.maxWidth,
    // the header band's box: the page's, or — a record under a wider listing — the listing's
    mateuHeaderMaxWidth: headerStyle ? headerStyle.maxWidth : pageStyle.maxWidth,
    mateuPageMargin: pageStyle.margin,
    mateuPagePadding: bleedingHeader ? '0' : pageStyle.padding,
    mateuBandBoxMargin: headerStyle ? headerStyle.margin : '0 auto',
    // @Compact: the content container takes the Redwood high-density class (app.css maps it onto
    // Redwood's own tokens — the small control height, the 1x form-layout spacing); PRECOMPUTED,
    // the VB expression evaluator has no ternaries
    mateuPageDensityClass: pageDensityOf(host) === 'compact' ? 'mateu-density-compact' : '',
    // the item overview, collection detail, general overview and task organizer templates OWN the page:
    // their header band sits on the page itself and they draw their own card — the content
    // container's would frame both (app.css)
    // …and an edge-to-edge page drops the inner sections' own 48px gutters: its content is the canvas
    mateuPageHostClass: [ownsCard ? 'mateu-iop-host' : '', pw === 'edgeToEdge' ? 'mateu-page-edge' : pw === 'fullWidth' ? 'mateu-page-full' : ''].filter(Boolean).join(' '),
  }
  // a MESSAGE page: the content container IS the card (app.css .mateu-message-card-host places it
  // near the top of the viewport, over the illustrated background); its width is the template's
  const message = templatedMessageOf(host)
  if (message) {
    out.mateuShellPageLayout = 'edgeToEdge'
    out.mateuPageHostClass = 'mateu-message-card-host'
    out.mateuPageMaxWidth = message.width || ''
    out.mateuHeaderMaxWidth = message.width || ''
    out.mateuPageMargin = ''
    out.mateuPagePadding = ''
    return { vars: out, pageWidth: 'edgeToEdge' }
  }
  if (band) {
    if (!headerStyle) out.mateuBandBoxMargin = pageStyle.margin
    const parts = (out.mateuPageMargin || '0').split(' ')
    parts[0] = '-40px'
    if (parts.length === 1) parts.push('auto')
    out.mateuPageMargin = parts.join(' ')
  }
  return { vars: out, pageWidth: pw }
}

/**
 * The floating action buttons on screen (@Fab): the page's (a method of the page class — its action
 * goes to the host) and the app's (a method of the @UI app — an app-level action), stacked above
 * the shell's own FAB. Primary-styled ones are the call to action.
 */
export function fabsOf(shell, host) {
  // a YAML page declares its FABs on its `type: Form` (FabDto, the same wire field)
  const page = host && host.tree ? pageHeaderNodeOf(host.tree) : null
  const row = (f, appLevel) => ({
    key: (appLevel ? 'app:' : 'page:') + (f.id || f.actionId),
    label: f.label || f.actionId || '',
    iconClass: ojIconOrGenericOf(f.icon) || 'oj-ux-ico-plus',
    actionId: f.actionId || '',
    parameters: {},
    appLevel,
    chroming: f.buttonStyle === 'primary' || !f.buttonStyle ? 'callToAction' : 'outlined',
  })
  return [
    ...((page && page.metadata && page.metadata.fabs) || []).filter((f) => f && f.actionId).map((f) => row(f, false)),
    ...((shell && shell.fabs) || []).filter((f) => f && f.actionId).map((f) => row(f, true)),
  ]
}
