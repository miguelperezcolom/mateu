import React, { useEffect, useReducer } from 'react'
import { Button } from '@kit'
import { actionScopeOf } from '@rn/core/actionMenus'
import { isBackButton, isNavButton } from '@infra/ui/toolbarButtonKinds.ts'
import { SELECTION_CHANGED_EVENT, withSelectionGate } from '@infra/ui/selectionGate.ts'
import { useController } from '@mr/render/ViewHost'
import { useButtonPress } from '@mr/render/useButtonPress'
import { buttonVariantOf } from '../looks'
import { ActionBar, ActionTreeButton, useActionRunner } from '../actions/ActionMenus'

type Dict = Record<string, unknown>
type Ctx = { state: Dict; data?: unknown }

const idOf = (b: Dict): string => String(b['actionId'] ?? b['id'] ?? '')

/**
 * A page header's toolbar, the web header's layout: the way back (back / backToList / cancel-view)
 * is the chevron before the title, Cancel-like buttons sit apart on the left of the actions with a
 * divider, the actions follow; a button with children is a split button when it says `split`
 * (checked first), else a menu of them (actions/ActionMenus.tsx).
 */
export function splitToolbar(toolbar: Dict[], backAsChevron: boolean): { back: Dict | undefined; nav: Dict[]; actions: Dict[] } {
  const back = backAsChevron ? toolbar.find((b) => isBackButton(idOf(b))) : undefined
  const nav = toolbar.filter((b) => b !== back && isNavButton(idOf(b)))
  const actions = toolbar.filter((b) => b !== back && !isNavButton(idOf(b)))
  return { back, nav, actions }
}

/**
 * A button that COMMITS the page's edit (save, create, submit, apply…) — what a floorplan with a
 * footer bar (Fiori's object page in edit mode) puts there, with the Cancel-like ones.
 */
export function isCommitButton(b: Dict): boolean {
  const COMMIT = /^(save|create|submit|update|apply|confirm|done|finish)(\b|[-_ ]|$)/i
  return COMMIT.test(idOf(b)) || COMMIT.test(String(b['label'] ?? '').trim())
}

/** Runs a header button: a `route` navigates, anything else is the page's own action. */
export function useHeaderPress(ctx: Ctx) {
  const controller = useController()
  const press = useButtonPress()
  return (b: Dict, label = '') => press(b, ctx, () => {
    const id = idOf(b)
    if (id) void controller.runAction(id, (b['parameters'] as Dict | undefined) ?? undefined)
  }, label || String(b['label'] ?? ''))
}

/**
 * What the page's data says about a header button: `<actionId>.hidden` drops it (the web header's
 * rule), and one that needs selected rows is disabled while the page's listing has none.
 */
export function shownButtons(buttons: Dict[], ctx: Ctx): Dict[] {
  const data = (ctx.data ?? {}) as Dict
  const selection = ctx.state['crud_selected_items']
  return buttons
    .filter((b) => !data[`${idOf(b)}.hidden`])
    .map((b) => (b['rowsSelectedRequired'] === true ? withSelectionGate(b as never, selection) as Dict : b))
}

/** The page's runner of header buttons: `confirm` first, then a `route` navigates or the page's action runs. */
function useHeaderRunner(ctx: Ctx) {
  const controller = useController()
  return useActionRunner(ctx, (id, parameters) => void controller.runAction(id, parameters))
}

/**
 * The page's toolbar: the way-back buttons, a divider, then the actions — those that do not fit go
 * under "More" (hierarchical actions: sections, submenus, enabledWhen/visibleWhen, confirm).
 */
/**
 * The page's context with the rows its listing has selected now: the listing writes them into the
 * controller's state and announces the change, so a header button gated on the selection (the
 * listing's toolbar, drawn in the page header when the listing IS the page) follows it.
 */
function useLiveSelection(ctx: Ctx): Ctx {
  const controller = useController()
  const [, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    document.addEventListener(SELECTION_CHANGED_EVENT, bump)
    return () => document.removeEventListener(SELECTION_CHANGED_EVENT, bump)
  }, [])
  const live = (controller?.currentComponentState as Dict | undefined)?.['crud_selected_items']
  return Array.isArray(live) ? { ...ctx, state: { ...ctx.state, crud_selected_items: live } } : ctx
}

export function HeaderButtons({ nav: allNav, actions: allActions, ctx: pageCtx }: { nav: Dict[]; actions: Dict[]; ctx: Ctx }) {
  const ctx = useLiveSelection(pageCtx)
  const nav = shownButtons(allNav, ctx)
  const actions = shownButtons(allActions, ctx)
  const scope = actionScopeOf(ctx)
  const onRun = useHeaderRunner(ctx)
  return (
    <>
      {nav.map((b, i) => <ActionTreeButton key={`n${i}`} button={b} ctx={ctx} scope={scope} onRun={onRun} />)}
      {nav.length > 0 && actions.length > 0 && <span className="mateu-page-toolbar-divider" aria-hidden="true" />}
      <ActionBar buttons={actions} ctx={ctx} scope={scope} onRun={onRun} />
    </>
  )
}

/** One header (or form footer) button: split, group menu or plain — see ActionTreeButton. */
export function HeaderButton({ button, ctx }: { button: Dict; ctx: Ctx }) {
  const onRun = useHeaderRunner(ctx)
  return <ActionTreeButton button={button} ctx={ctx} scope={actionScopeOf(ctx)} onRun={onRun} />
}

/**
 * A bottom-bar or header button outside a group (kept for callers of the old export). While its action
 * runs, the busy button (resilience/pressedControl.ts) draws the spinner and busy label inside it.
 */
export function ActionButton({ button, onPress, disabled, label }: { button: Dict; onPress: () => void; disabled: boolean; label: string }) {
  return (
    <Button variant={buttonVariantOf(button)} disabled={disabled || button['disabled'] === true} onClick={onPress}>
      {label}
    </Button>
  )
}

