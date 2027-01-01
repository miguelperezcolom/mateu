import {
  HOST_ID, overlayOf, withListingSelection, validationOf, formRefusalOf, listActionRequestOf, ROW_VALIDATING_VERBS,
  validateRow, rowEditorOf, overlayTransportOf, actionTransportOf, formSectionsOf, rowsRefusalOf,
} from './reduceContexts.mjs'
import { interpolate } from './core/content.mjs'
import { withTypedValues } from './core/rowEditor.mjs'
import { withNestedSelection, NESTED_LISTING_PARAM } from './core/listing.mjs'
import { withGridFieldSelections } from './tables.mjs'
import { hostSaveIslandsOf } from './shellFlows.mjs'

// WHAT AN ACTION SENDS, decided before anything leaves (runMateuAction used to decide it inline):
// the state it carries (the drawer's with its draft, or the host's with the form draft and the
// listing's selection), whether it may leave at all (rows required, required fields empty, a row
// editor with empty required fields), and to which ServerSide it goes (the list container, a form
// embedded in the overlay, the component that declares it, or the mediator). Pure — tested in Node.

/**
 * @param {object} reg     the registry before the action
 * @param {string} id      the action id
 * @param {object} inputs  { draft, drawerDraft, rowDraft, parameters, listing, listingRows,
 *                           listingSelection, formSections, island: { id, draft, seed } (the page's
 *                           merged island, for the host-save islands) }
 * @returns {object} either a stop — { stop: 'selectionRequired' } | { stop: 'fieldErrors', missing }
 *   | { stop: 'rowErrors', rowErrors, rowEditor } — or what to send: { componentState, parameters,
 *   transportCtx, transportExtra, listReq, overlay, host }
 */
export function outboundActionOf(reg, id, inputs = {}) {
  const { draft = {}, drawerDraft = {}, rowDraft = {}, listing, listingRows, listingSelection, formSections } = inputs
  let parameters = inputs.parameters
  const host = reg.contexts[HOST_ID]
  const overlay = overlayOf(reg)
  let componentState = overlay
    ? Object.assign({}, overlay.state, drawerDraft)
    : Object.assign({}, host && host.state, draft)

  // what was typed in a combobox that takes free values, as the value to send
  componentState = withTypedValues(overlay ? overlaySurfaceOf(reg) || overlay.tree : host && host.tree, componentState, (overlay || host || {}).data)
  // a host action on a listing with selection carries the marked rows (crud_selected_items), as
  // in Vaadin; the drawer's do not (they act on ITS record)
  // …and an action on the toolbar of a listing NESTED in the page (a record's documents) carries
  // the rows marked on THAT listing
  const nestedKey = parameters && parameters[NESTED_LISTING_PARAM]
  if (nestedKey) {
    parameters = { ...parameters }
    delete parameters[NESTED_LISTING_PARAM]
  }
  if (!overlay) componentState = withNestedSelection(componentState, host, id, nestedKey)
  // the row selected on each grid field of the form, at any depth (`<fieldId>_selected_items`, A6)
  if (!overlay) componentState = withGridFieldSelections(componentState)
  if (!overlay && listing && listing.rowsSelectionEnabled) {
    componentState = withListingSelection(componentState, listing, listingRows, listingSelection)
    if ((listing.selectionRequired || []).indexOf(id) >= 0 && !componentState.crud_selected_items.length) {
      return { stop: 'selectionRequired' }
    }
  }
  // validationRequired (a wizard's next, a form's save): empty required fields and the wire
  // validations that fail (a bound, a pattern) are marked on their field and the action does not
  // leave — what Vaadin does in the browser; the server checks again
  const validation = !overlay && validationOf(host, id)
  if (validation) {
    const refusal = formRefusalOf(formSections, host && host.state, draft,
      host && host.tree && host.tree.validations, validation.fields,
      host && host.tree && host.tree.rules)
    // the broken cells of the grids edited in their rows (core/gridRows.mjs), marked in their cells
    const rows = rowsRefusalOf(host && host.tree, Object.assign({}, host && host.state, draft), validation.fields)
    if (rows.missing.length) {
      refusal.missing = [...refusal.missing, ...rows.missing]
      refusal.messages = { ...refusal.messages, ...rows.messages }
    }
    if (refusal.missing.length) return fieldErrorsStop(refusal, false)
    // ONE Save across levels (A2/A5): the loaded islands taking part in it post their own state
    const islands = hostSaveIslandsOf(reg, inputs.island)
    if (islands) componentState = { ...componentState, _islands: islands }
  }
  // ...and the same for a form that is a component of its own INSIDE the overlay (the crud's
  // create/edit drawer, an EmbeddedView): its create/save is declared validated by ITS ServerSide.
  // Its draft was sent unchecked — an empty required field reached the server, which refused it.
  const surface = overlay && overlaySurfaceOf(reg)
  const overlayValidation = surface && validationOf({ tree: surface }, id)
  if (overlayValidation) {
    const refusal = formRefusalOf(overlay.sections, overlay.state, drawerDraft, surface.validations,
      overlayValidation.fields, surface.rules)
    if (refusal.missing.length) return fieldErrorsStop(refusal, true)
  }
  // LIST ACTIONS (the "+" / Edit / Remove of a form's list and its modal editor's buttons) go to
  // the CONTAINER's ServerSide with ITS state, the dialog's row in parameters.initiatorState
  const listReq = !overlay && listActionRequestOf(reg, id, { hostDraft: draft, rowDraft, parameters: parameters || {} })
  let transportCtx = host
  if (listReq) {
    // Save / Create validate the row IN the dialog
    if (ROW_VALIDATING_VERBS[listReq.verb]) {
      const rowCtx = reg.contexts[listReq.fieldId + '-container']
      const rowErrors = validateRow(rowCtx, rowDraft)
      if (Object.keys(rowErrors).length) {
        return { stop: 'rowErrors', rowErrors, rowEditor: rowEditorOf(reg, { rowDraft, errors: rowErrors }) }
      }
    }
    componentState = listReq.componentState
    parameters = listReq.parameters
    transportCtx = listReq.ctx
  }
  // TO WHICH ServerSide: a form embedded in the overlay (an EmbeddedView) gets it with its state
  // and no route; the component of the host that declares it gets it; the rest go to the mediator
  let transportExtra = {}
  const overlayTransport = overlay && !listReq ? overlayTransportOf(reg, id) : null
  if (overlayTransport) {
    transportCtx = overlayTransport
    transportExtra = { route: '', consumedRoute: '' }
  } else if (!listReq && !overlay) {
    transportCtx = actionTransportOf(host, id)
  }
  return { componentState, parameters, transportCtx, transportExtra, listReq, overlay, host }
}

/**
 * The browser's refusal of an action of a SURFACE of its own — an inline island, a MicroFrontend,
 * the page's embedded island (`ctxId`) — before it leaves: its validationRequired action with
 * required fields empty, or a wire validation failing, on ITS form (its tree, its state + `draft`).
 * `{ missing, messages }` to mark on the fields and focus the first, or null when it may leave.
 * The page's and the overlay's actions had it (outboundActionOf); an island's went out unchecked,
 * the server refused it and only a page band said so — no field marked, the focus left on the
 * button (Explorer F2: the validation and focus-on-errors entries, both drawn as islands).
 */
export function surfaceRefusalOf(reg, ctxId, actionId, draft = {}) {
  const ctx = reg && reg.contexts && reg.contexts[ctxId]
  const validation = ctx && validationOf(ctx, actionId)
  if (!validation) return null
  const merged = Object.assign({}, ctx.state || {}, draft || {})
  const refusal = formRefusalOf(formSectionsOf(ctx.tree, merged, ctx.data || {}), ctx.state, draft,
    ctx.tree && ctx.tree.validations, validation.fields, ctx.tree && ctx.tree.rules)
  return refusal.missing.length ? refusal : null
}

/** The stop of an action refused in the browser: the fields to mark, the messages the wire
 *  validations gave (the required ones take their JET text), and whether they are in the overlay. */
function fieldErrorsStop(refusal, inOverlay) {
  const stop = { stop: 'fieldErrors', missing: refusal.missing }
  if (Object.keys(refusal.messages).length) stop.messages = refusal.messages
  if (inOverlay) stop.inOverlay = true
  return stop
}

/** The ServerSide form of the top overlay (its `surface`), or null when it has none. */
function overlaySurfaceOf(reg) {
  const id = reg && reg.stack && reg.stack.length ? reg.stack[reg.stack.length - 1] : null
  const top = id && reg.contexts ? reg.contexts[id] : null
  return (top && top.surface) || null
}

/**
 * The fields the SERVER refused in the answer to an action (a data fragment carrying `errors`:
 * fieldId → messages — what a crud drawer's refused save sends for its form): → { missing,
 * messages, inOverlay } to mark exactly as a browser-side refusal, or null.
 */
export function refusedFieldsOf(increment, reg) {
  for (const fr of (increment && increment.fragments) || []) {
    const errors = fr && fr.data && fr.data.errors
    if (!errors || typeof errors !== 'object') continue
    const messages = {}
    for (const fieldId of Object.keys(errors)) {
      const list = Array.isArray(errors[fieldId]) ? errors[fieldId] : [errors[fieldId]]
      const text = list.filter((m) => m != null && String(m).trim()).map(String).join(' ')
      if (text && fieldId !== '_component') messages[fieldId] = text
    }
    if (!Object.keys(messages).length) continue
    const target = fr.targetComponentId
    const contexts = (reg && reg.contexts) || {}
    const inOverlay = ((reg && reg.stack) || []).some((ctxId) => {
      const ctx = contexts[ctxId]
      return ctx && (ctxId === target || (ctx.surface && ctx.surface.id === target) || (ctx.tree && ctx.tree.id === target))
    })
    return { missing: Object.keys(messages), messages, inOverlay }
  }
  return null
}

/**
 * Did the action's answer RE-RENDER the host (a new component with another id)? Then, as the web
 * does (applyFragment → triggerOnLoad), what just arrived asks for its OnLoad load — without it a
 * listing repainted by an action came back empty.
 */
export function hostReRendered(lastIncrement, hostBefore, hostNow) {
  return !!(lastIncrement && (lastIncrement.fragments || []).some((f) => f.component && f.action !== 'Add'))
    && !!(hostNow && hostNow.tree && hostBefore && hostBefore.tree && hostNow.tree.id !== hostBefore.tree.id)
}

/** Did an increment touch the host (any fragment that is not an overlay Add)? */
export const touchesHost = (inc) => ((inc && inc.fragments) || []).some((f) => f.action !== 'Add')

/** An answer that ONLY brings messages (a wizard refusing to leave its step) does not change the
 *  screen: re-projecting it would repaint the form with the server's state and lose what was typed. */
export function onlyMessagesAnswer({ hostRepainted, flipRoute, events, overlayBefore, overlayNow, lastIncrement }) {
  return !hostRepainted && !flipRoute && !(events || []).length && !overlayBefore && !overlayNow
    && !!lastIncrement && !(lastIncrement.fragments || []).length && !(lastIncrement.commands || []).length
}

/**
 * WHAT A CLICK ON A DISPLAY-BLOCK BUTTON DOES: a Button whose actionable is a RouteLink carries the
 * link's `route` (the server's ButtonMapper puts it there; the projection keeps it) and NAVIGATES
 * to it — there is nothing behind its actionId on the server (a YAML page has no view model), so
 * running it did nothing. Any other button runs its action. Pure — tested in Node.
 * @param {{ actionId?: string, parameters?: object, route?: string }} button
 * @returns {{ navigate: string } | { actionId: string, parameters: object }}
 */
/** The state a navigating button's route is read against: the screen's, with what is typed over it. */
export function routeStateOf(reg, draft) {
  return { ...reg?.contexts?.[HOST_ID]?.state, ...draft }
}

/**
 * The last guard before an action leaves for the server: is `actionId` a RouteLink BUTTON of the
 * screen on display? Then it navigates, whatever surface the click came from — a header painted
 * from a projection older or newer than the registry (a slow load: the URL already said
 * /missions/52, the header lagged) handed its id over without the route, and the server answered
 * the label's echo with 403. `{ navigate: route }`, `{ navigate: null }` when its route cannot be
 * read yet (nothing to send either), or null when it is a real action.
 */
export function routedActionOf(reg, actionId, draft) {
  const host = reg?.contexts?.[HOST_ID]
  if (!host?.tree || !actionId) return null
  let template = null
  const seen = new Set()
  const walk = (n) => {
    if (template != null || !n || typeof n !== 'object' || seen.has(n)) return
    seen.add(n)
    if (n.actionId === actionId && typeof n.route === 'string' && n.route.trim()) { template = n.route; return }
    for (const v of Array.isArray(n) ? n : Object.values(n)) walk(v)
  }
  walk(host.tree)
  if (template == null) return null
  const click = blockClickOf({ actionId, route: template, state: routeStateOf(reg, draft) })
  const to = click.navigate || ''
  // an unresolved placeholder left a gap (`missions//edit`, `missions/`): the record is not there yet
  const readable = to !== '' && !to.includes('${') && !to.includes('//') && !to.endsWith('/')
  return { navigate: readable ? to : null }
}

export function blockClickOf({ actionId, parameters, route, state } = {}) {
  // a RouteLink's route is a template over the screen's state (`missions/${state.id}/edit`): it went
  // out with the literal placeholder wherever the projection had not interpolated it already
  if (typeof route === 'string' && route.includes('${')) route = interpolate(route, state || {})
  if (typeof route === 'string' && route.trim() !== '') return { navigate: route.trim() }
  return { actionId: actionId || '', parameters: parameters || {} }
}
