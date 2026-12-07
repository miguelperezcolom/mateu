// Hierarchical actions (design/backoffice-components.md §B, "implementation contract"): the PURE
// rules every renderer applies to an action tree — whether an item is shown and enabled (and why
// not), the question it asks before running, the entries of a menu (sections, separators, nested
// submenus capped at three levels) and which toolbar buttons overflow into «More ▾».
//
// The reference is libs/mateu `infra/ui/actionTree.ts`; `conformance/client/action-enablement.json`
// pins both (test-conformance.mjs runs it here). The expressions go through Redwood's own sandboxed
// evaluator (rules.mjs), the `${…}` texts through content.mjs's interpolate. No DOM.
//
// Below the rules: the PROJECTIONS the templates paint — an oj-menu's items (nested oj-menu for a
// submenu, an empty oj-option as divider, a disabled heading row) and a button's look when it is
// disabled with a reason.

import { expressionOutcome } from './rules.mjs'
import { interpolate } from './core/content.mjs'

/** Menus are drawn three levels deep at most: the trigger's menu, a submenu, a sub-submenu. */
// Plain code-point order (not the locale's): every port picks the same key.
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

export const MAX_MENU_DEPTH = 3

const ACTION_SELECTED_SUFFIX = '_selected_items'

/**
 * The selected rows a button's expressions see: its own listing's (`<listingId>_selected_items`),
 * else the crud's (`crud_selected_items`), else the first `*_selected_items` array by sorted key,
 * else none. The servers apply the same rule with no listing id.
 */
export function selectionOf(state, listingId) {
  if (!state || typeof state !== 'object') return []
  if (listingId) {
    const own = state[listingId + ACTION_SELECTED_SUFFIX]
    if (Array.isArray(own)) return own
  }
  const crud = state['crud' + ACTION_SELECTED_SUFFIX]
  if (Array.isArray(crud)) return crud
  const key = Object.keys(state).filter((k) => k.endsWith(ACTION_SELECTED_SUFFIX) && Array.isArray(state[k])).sort(byCodePoint)[0]
  return key ? state[key] : []
}

const actionContextOf = (scope = {}) => {
  const selection = Array.isArray(scope.selection) ? scope.selection : []
  return {
    state: scope.state || {},
    data: scope.data || {},
    appState: scope.appState || {},
    appData: scope.appData || {},
    selection,
    selectionCount: selection.length,
  }
}

/** An expression's truth; one that cannot be evaluated counts as TRUE (fail open: the server
 *  re-check is the backstop). */
const actionRuleHolds = (expression, ctx) => {
  if (expression == null || !String(expression).trim()) return true
  const out = expressionOutcome(expression, ctx)
  return out.ok ? !!out.value : true
}

const actionText = (template, ctx) => {
  if (template == null || !String(template).trim()) return null
  const { state, ...rest } = ctx
  const out = interpolate(template, state, rest)
  return out && out.trim() ? out : null
}

/** Whether `node` is shown and enabled in `scope`, why not, and what it asks first. */
export function actionState(node, scope = {}) {
  const n = node || {}
  const ctx = actionContextOf(scope)
  const visible = actionRuleHolds(n.visibleWhen, ctx)
  const enabled = !n.disabled
    && (!n.rowsSelectedRequired || ctx.selectionCount > 0)
    && actionRuleHolds(n.enabledWhen, ctx)
  return {
    visible,
    enabled,
    reason: enabled ? null : actionText(n.disabledReason, ctx),
    confirm: actionText(n.confirm, ctx),
  }
}

const childrenOfAction = (node) => (node && Array.isArray(node.children) ? node.children.filter(Boolean) : [])

/** Whether a group still has something to show: a leaf when visible, a group when a child is. */
export function hasVisibleAction(node, scope = {}) {
  if (!node || !actionState(node, scope).visible) return false
  const kids = childrenOfAction(node)
  if (!kids.length) return true
  return kids.some((child) => hasVisibleAction(child, scope))
}

/**
 * The entries of a menu built from `items` (a group's `children`) at menu level `level` (1 = the
 * trigger's own menu): hidden items and emptied groups dropped, a separator before an item that asks
 * for one and wherever the section changes (a heading when the new section has a name), never a
 * leading, trailing or doubled separator; a group opens a submenu up to level MAX_MENU_DEPTH, where
 * it becomes a heading followed by its items, inlined.
 */
export function menuEntries(items, scope = {}, level = 1) {
  const raw = []
  let currentSection = ''
  let first = true
  for (const node of items || []) {
    if (!hasVisibleAction(node, scope)) continue
    const section = node.section != null ? String(node.section).trim() : ''
    const sectionChanged = !first && section !== currentSection
    if (node.separatorBefore || sectionChanged || (first && section)) {
      raw.push({ kind: 'separator' })
      if (section && (sectionChanged || first)) raw.push({ kind: 'heading', label: section })
    }
    currentSection = section
    first = false
    const st = actionState(node, scope)
    const kids = childrenOfAction(node)
    if (kids.length) {
      if (level >= MAX_MENU_DEPTH) {
        raw.push({ kind: 'separator' })
        raw.push({ kind: 'heading', label: node.label || '' })
        raw.push(...menuEntries(kids, scope, level))
        raw.push({ kind: 'separator' })
        continue
      }
      raw.push({ kind: 'item', label: node.label || '', actionId: node.actionId, route: node.route,
        enabled: st.enabled, reason: st.reason, confirm: st.confirm,
        children: menuEntries(kids, scope, level + 1), node })
      continue
    }
    raw.push({ kind: 'item', label: node.label || '', actionId: node.actionId, route: node.route,
      enabled: st.enabled, reason: st.reason, confirm: st.confirm, node })
  }
  // no separator first, last or twice in a row
  const out = []
  for (const entry of raw) {
    if (entry.kind === 'separator' && (out.length === 0 || out[out.length - 1].kind === 'separator')) continue
    out.push(entry)
  }
  while (out.length && out[out.length - 1].kind === 'separator') out.pop()
  return out
}

/**
 * Which toolbar buttons stay inline and which go into «More ▾» when only `capacity` fit: hidden
 * ones dropped; all inline when they fit; otherwise `capacity - 1` slots (one is the «More»
 * trigger) go first to the primary-styled buttons, then to the rest, both in declared order; the
 * inline ones keep their declared order and the remainder become the «More» menu, in declared order.
 */
export function overflowSplit(buttons, capacity, scope = {}) {
  const shown = (buttons || []).filter((b) => hasVisibleAction(b, scope))
  if (shown.length <= capacity) return { inline: shown, overflow: [] }
  const slots = Math.max(0, capacity - 1)
  const chosen = new Set()
  for (const b of shown) if (chosen.size < slots && b.buttonStyle === 'primary') chosen.add(b)
  for (const b of shown) if (chosen.size < slots) chosen.add(b)
  return { inline: shown.filter((b) => chosen.has(b)), overflow: shown.filter((b) => !chosen.has(b)) }
}

// ── Projections for the JET templates ──────────────────────────────────────────────────────────

/** Whether a wire button (or AppHeaderAction / row action) uses anything of the action tree that a
 *  plain button does not: the rules above only change what they draw when it does. */
export const isActionGroup = (node) => !!node && !node.actionId && !node.route && childrenOfAction(node).length > 0

/**
 * The items of a JET oj-menu (legacy oj-menu: nested oj-menu for a submenu, an empty oj-option as a
 * divider) for a menu's entries. Each item has a unique `value` — its path in the tree ("2", "2.0.1")
 * — that `actionMenuChoiceOf` resolves; `target` says what a pick does (`targetOf(entry)`).
 * Headings are disabled rows (`isHeading`): JET's legacy menu has no group heading of its own.
 * A disabled item carries its reason as `reason` (the title and accessible description of its row).
 */
export function actionMenuItemsOf(entries, targetOf, prefix = '') {
  return (entries || []).map((e, i) => {
    const value = prefix + String(i)
    if (e.kind === 'separator') return { value: 'sep' + value, label: '', isSeparator: true, isHeading: false, isItem: false, disabled: true, hasSubmenu: false, submenu: [] }
    if (e.kind === 'heading') return { value: 'head' + value, label: e.label, isSeparator: false, isHeading: true, isItem: false, disabled: true, hasSubmenu: false, submenu: [] }
    const submenu = e.children ? actionMenuItemsOf(e.children, targetOf, value + '.') : []
    const target = submenu.length ? null : (targetOf ? targetOf(e) : null)
    return {
      value,
      label: e.label,
      isSeparator: false,
      isHeading: false,
      isItem: true,
      hasSubmenu: submenu.length > 0,
      submenu,
      // a group's own row only opens its submenu; a leaf with nowhere to go is inert
      disabled: !e.enabled || (!submenu.length && !target),
      reason: e.reason || '',
      confirm: e.confirm || '',
      target,
    }
  })
}

/** What choosing `value` (an item's path) in a menu of `actionMenuItemsOf` items does: its target
 *  plus the question to ask first (`confirm`), or null (a heading, a disabled item, a group). */
export function actionMenuChoiceOf(items, value) {
  const v = String(value)
  for (const item of items || []) {
    if (item.value === v) return item.isItem && !item.disabled && item.target ? { ...item.target, confirm: item.confirm || '' } : null
    if (item.hasSubmenu && v.startsWith(item.value + '.')) return actionMenuChoiceOf(item.submenu, value)
  }
  return null
}

/** Whether any item of an action tree carries a confirm text: what the confirmation lookup reads. */
export function confirmOfActionIn(root, actionId, scope = {}) {
  if (!root || !actionId) return null
  const seen = new Set()
  let found = null
  const walk = (node, depth) => {
    if (found || !node || typeof node !== 'object' || depth > 40 || seen.has(node)) return
    seen.add(node)
    if (Array.isArray(node)) { for (const x of node) walk(x, depth + 1); return }
    if (node.actionId === actionId && typeof node.confirm === 'string' && node.confirm.trim()) { found = node; return }
    for (const k of Object.keys(node)) {
      const v = node[k]
      if (v && typeof v === 'object') walk(v, depth + 1)
    }
  }
  walk(root, 0)
  return found ? actionState(found, scope).confirm : null
}

/**
 * A toolbar's buttons as a FLAT list of leaves, for a header that lays out its own actions with
 * its own overflow (Spectra's oj-sp headers: a flat `secondaryActions`, no submenus — never
 * re-drawn by us): hidden ones dropped, a group stands for its visible leaves (depth first), a split
 * button for its primary followed by its leaves. Each leaf carries the group path it came from.
 */
export function flatActionLeavesOf(buttons, scope = {}) {
  const out = []
  const walk = (b) => {
    if (!b || !hasVisibleAction(b, scope)) return
    const kids = childrenOfAction(b)
    if (b.split && kids.length) { out.push({ ...b, children: [], split: false }); kids.forEach(walk); return }
    if (!b.actionId && !b.route && kids.length) { kids.forEach(walk); return }
    out.push(b)
  }
  for (const b of buttons || []) walk(b)
  return out
}

/** The rule a header item re-evaluates when the selection changes (enabledWhen / disabledReason,
 *  with the scope it was projected with), or null when it declares none. */
export function selectionRuleOf(b, scope = {}) {
  if (!b || !(b.enabledWhen && String(b.enabledWhen).trim())) return null
  return { rule: { enabledWhen: b.enabledWhen, disabledReason: b.disabledReason || '' },
    ruleScope: { state: scope.state || {}, data: scope.data || {}, appState: scope.appState || {}, appData: scope.appData || {} } }
}

/** Whether an item carrying a selectionRuleOf rule is enabled for the selected `rows`. */
export function ruleHoldsFor(item, rows) {
  if (!item || !item.rule) return true
  return actionState(item.rule, { ...(item.ruleScope || {}), selection: Array.isArray(rows) ? rows : [] }).enabled
}
