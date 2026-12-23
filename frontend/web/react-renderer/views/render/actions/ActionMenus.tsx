import React, { useEffect, useRef, useState } from 'react'
import { ActionList, ActionMenu, Button, ButtonGroup, IconButton } from '@kit'
import { KebabHorizontalIcon, TriangleDownIcon } from '@kit/icons'
import { interpolate } from '@rn/core/expressions'
import { buttonGroupMembers, splitButtonParts } from '@rn/core/buttonGroup'
import { buttonPressOf } from '@rn/core/buttonRoute'
import {
  actionMenuWords, actionScopeOf, itemConfirmation, menuBlocks, menuEntries, runConfirmed, toolbarCapacity, toolbarLayout, triggerState,
  type ActionNode, type ActionScope, type MenuEntry,
} from '@rn/core/actionMenus'
import { useController } from '@mr/render/ViewHost'
import { useButtonPress } from '@mr/render/useButtonPress'
import { pageLayout, rowRoom } from '@mr/render/rowRoom'
import { buttonVariantOf } from '../looks'
import { tx } from '@mr/i18n/texts'

type Dict = Record<string, unknown>
type Ctx = { state?: unknown; data?: unknown; appState?: unknown; appData?: unknown }
type Item = Extract<MenuEntry, { kind: 'item' }>
/** Runs a picked/pressed node: its `confirm` asked first (null: at once). */
export type RunNode = (node: ActionNode, confirm: string | null) => void

/**
 * Hierarchical actions on the React web renderers (design/backoffice-components.md §B): every menu
 * of actions — a ButtonGroup, a split button's ▾, a row's ⋮, the app header's menus, a toolbar's
 * "More" — is the core's menu model (`@rn/core/actionTree` menuEntries) drawn with the kit's
 * ActionMenu + ActionList: a section is a group with its heading, a separator a divider, a submenu
 * a nested ActionMenu anchored on its item (→ opens, ← / Esc closes), a disabled item with a reason
 * stays reachable and says why (the kit's inactive item), and a `confirm` is asked before it runs.
 */

/** The words of action menus, in the page's language. */
export const menuWords = () => ({
  ...actionMenuWords(typeof document !== 'undefined' ? document.documentElement.lang : 'en'),
  ok: tx('ok'), cancel: tx('cancel'), moreActions: tx('moreActions'),
})

/** One item of a menu: a submenu when it has children, else an action (inactive with its reason). */
function MenuItem({ item, onPick }: { item: Item; onPick: (item: Item) => void }) {
  if (item.children) {
    return (
      <ActionMenu>
        <ActionMenu.Anchor><ActionList.Item>{item.label}</ActionList.Item></ActionMenu.Anchor>
        <ActionMenu.Overlay side="outside-right"><MenuList entries={item.children} onPick={onPick} /></ActionMenu.Overlay>
      </ActionMenu>
    )
  }
  const danger = (item.node as unknown as Dict)['color'] === 'error'
  return (
    <ActionList.Item
      // a disabled item with a reason stays reachable and reads it; without one it is plain disabled
      disabled={!item.enabled && !item.reason}
      inactiveText={!item.enabled && item.reason ? item.reason : undefined}
      variant={danger ? 'danger' : 'default'}
      onSelect={() => { if (item.enabled) onPick(item) }}
    >
      {/* a row action with records behind it ("Notes (3)") is emphasised, like the action panel's */}
      {item.node.populated ? <span style={{ fontWeight: 600 }}>{item.label}</span> : item.label}
    </ActionList.Item>
  )
}

/** A menu's entries as the kit's action list: groups (a section's heading), dividers, items. */
export function MenuList({ entries, onPick }: { entries: MenuEntry[]; onPick: (item: Item) => void }) {
  return (
    <ActionList>
      {menuBlocks(entries).map((block, b) => (
        <React.Fragment key={b}>
          {b > 0 && <ActionList.Divider />}
          {block.heading ? (
            <ActionList.Group>
              <ActionList.GroupHeading>{block.heading}</ActionList.GroupHeading>
              {block.items.map((item, i) => <MenuItem key={i} item={item} onPick={onPick} />)}
            </ActionList.Group>
          ) : block.items.map((item, i) => <MenuItem key={i} item={item} onPick={onPick} />)}
        </React.Fragment>
      ))}
    </ActionList>
  )
}

/**
 * How a node of a screen runs: its `confirm` first (the session's confirmation dialog), then a
 * `route` navigates and anything else runs `run(actionId, parameters)`.
 */
export function useActionRunner(ctx: Ctx, run: (actionId: string, parameters?: Dict) => void): RunNode {
  const controller = useController()
  const press = useButtonPress()
  return (node, confirm) => {
    const d = node as unknown as Dict
    const id = String(node.actionId ?? d['id'] ?? '')
    const label = interpolate(String(node.label ?? ''), ctx as never)
    const { onPress } = press(d, ctx, () => { if (id) run(id, (d['parameters'] as Dict | undefined) ?? undefined) }, label)
    void runConfirmed(confirm, (q) => controller.session.confirmAction(itemConfirmation(q, { ...d, label }, menuWords())), onPress)
  }
}

/** A menu button: its children as the menu. Not drawn when every child is hidden. */
export function ActionMenuButton({ trigger, scope, onRun, label, variant, size, icon, ariaLabel }: {
  trigger: ActionNode
  scope: ActionScope
  onRun: RunNode
  label?: string
  variant?: string
  size?: 'small' | 'medium' | 'large'
  /** an icon-only trigger (a row's ⋮), named by `ariaLabel` */
  icon?: React.ElementType
  ariaLabel?: string
}) {
  const st = triggerState(trigger, scope)
  if (!st.visible) return null
  const entries = menuEntries(trigger.children, scope)
  return (
    <ActionMenu>
      {icon ? (
        <ActionMenu.Anchor>
          <IconButton icon={icon} variant="invisible" size={size ?? 'small'} aria-label={ariaLabel ?? label ?? ''} disabled={!st.enabled} />
        </ActionMenu.Anchor>
      ) : (
        <ActionMenu.Button variant={(variant ?? 'default') as never} size={size} disabled={!st.enabled} title={st.reason ?? undefined}>
          {label ?? trigger.label}
        </ActionMenu.Button>
      )}
      <ActionMenu.Overlay><MenuList entries={entries} onPick={(item) => onRun(item.node, item.confirm)} /></ActionMenu.Overlay>
    </ActionMenu>
  )
}

const SIZE: Record<string, 'small' | 'medium' | 'large'> = { small: 'small', large: 'large' }

/**
 * A plain button of the tree: hidden by `visibleWhen`, disabled (with its reason as title) by its rules.
 * While its action runs, the busy button (resilience/pressedControl.ts) draws the design system's
 * spinner and the action's busy label inside it — ONE mechanism for every pressed control.
 */
function LeafButton({ button, ctx, scope, onRun, claimed }: { button: Dict; ctx: Ctx; scope: ActionScope; onRun: RunNode; claimed?: boolean }) {
  const node = button as unknown as ActionNode
  const st = triggerState(node, scope)
  if (!st.visible) return null
  const label = interpolate(String(button['label'] ?? ''), ctx as never)
  const unresolved = buttonPressOf(button, ctx).kind === 'unresolvedRoute'
  const shortcut = button['shortcut'] ? String(button['shortcut']) : undefined
  return (
    <>
      {/* `separatorBefore`: a divider ahead of it in its row */}
      {claimed && button['separatorBefore'] === true && <span aria-hidden="true" style={{ alignSelf: 'stretch', borderInlineStart: 'var(--borderWidth-thin) solid var(--borderColor-muted)', marginInline: 'var(--base-size-4)' }} />}
      <Button
        variant={buttonVariantOf(button)}
        disabled={!st.enabled || unresolved}
        onClick={() => onRun(node, st.confirm)}
        autoFocus={button['autofocus'] === true || undefined}
        size={SIZE[String(button['size'] ?? '').toLowerCase()]}
        title={st.reason ?? shortcut}
        aria-keyshortcuts={shortcut}
      >
        {label}
      </Button>
    </>
  )
}

/**
 * One wire Button of any bar or content: a split button (its own action + ▾ "More: …"), a group
 * (a menu button — it has no action of its own), or a plain button.
 */
export function ActionTreeButton({ button, ctx, scope, onRun, claimed }: { button: Dict; ctx: Ctx; scope: ActionScope; onRun: RunNode; claimed?: boolean }) {
  const label = interpolate(String(button['label'] ?? ''), ctx as never)
  const split = splitButtonParts(button)
  if (split) {
    if (!triggerState(split.primary as unknown as ActionNode, scope).visible) return null
    const entries = menuEntries(split.more as unknown as ActionNode[], scope)
    return (
      <ButtonGroup>
        <LeafButton button={split.primary} ctx={ctx} scope={scope} onRun={onRun} />
        {entries.length > 0 && (
          <ActionMenu>
            <ActionMenu.Anchor>
              <IconButton icon={TriangleDownIcon} aria-label={tx('moreNamed', { name: label }).trim()} variant={buttonVariantOf(button) === 'primary' ? 'primary' : 'default'} />
            </ActionMenu.Anchor>
            <ActionMenu.Overlay><MenuList entries={entries} onPick={(item) => onRun(item.node, item.confirm)} /></ActionMenu.Overlay>
          </ActionMenu>
        )}
      </ButtonGroup>
    )
  }
  if (buttonGroupMembers(button)) {
    return (
      <ActionMenuButton trigger={button as unknown as ActionNode} scope={scope} onRun={onRun}
        label={label || tx('actions')} variant={buttonVariantOf(button)} size={SIZE[String(button['size'] ?? '').toLowerCase()]} />
    )
  }
  return <LeafButton button={button} ctx={ctx} scope={scope} onRun={onRun} claimed={claimed} />
}

/**
 * How wide the bar may grow, times `share`: its container's room (`parent` — a row of its own,
 * measured in what holds it when it shrinks to its content: rowRoom.ts),
 * or its container's container (`grandparent` — a bar that shrinks to its content, like a header's
 * actions area).
 */
function useAvailableWidth(share: number, measure: 'parent' | 'grandparent'): [React.RefObject<HTMLSpanElement | null>, number] {
  const ref = useRef<HTMLSpanElement | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const parent = ref.current?.parentElement
    const host = measure === 'parent' ? parent : parent?.parentElement ?? parent
    if (!host || typeof ResizeObserver === 'undefined') return undefined
    const room = () => (measure === 'parent' ? rowRoom<HTMLElement>(host, pageLayout) : { width: host.clientWidth, watch: [host] })
    const read = () => setWidth(Math.floor(room().width * share))
    read()
    const ro = new ResizeObserver(read)
    new Set([host, ...room().watch]).forEach((el) => ro.observe(el))
    return () => ro.disconnect()
  }, [share, measure])
  return [ref, width]
}

/**
 * A toolbar of wire Buttons that do not all have to fit: the ones beyond the room it has go into a
 * "More ▾" menu (primaries stay out first — the core's overflowSplit), sections kept.
 */
export function ActionBar({ buttons, ctx, scope, onRun, share = 1, measure = 'grandparent', claimed, wrap }: {
  buttons: Dict[]; ctx: Ctx; scope: ActionScope; onRun: RunNode; share?: number; measure?: 'parent' | 'grandparent'; claimed?: boolean
  /** wraps each button drawn in the bar (not those under "More"): the content buttons' data-mateu-type */
  wrap?: (button: Dict, drawn: React.ReactElement) => React.ReactNode
}) {
  const [ref, width] = useAvailableWidth(share, measure)
  const labels = buttons.map((b) => interpolate(String(b['label'] ?? b['actionId'] ?? ''), ctx as never))
  const words = menuWords()
  const { inline, more } = toolbarLayout(buttons as unknown as ActionNode[], toolbarCapacity(labels, width), scope, words.more)
  return (
    <span ref={ref} className="mateu-action-bar" style={{ display: 'contents' }}>
      {inline.map((b, i) => {
        const drawn = <ActionTreeButton button={b as unknown as Dict} ctx={ctx} scope={scope} onRun={onRun} claimed={claimed} />
        return <React.Fragment key={i}>{wrap ? wrap(b as unknown as Dict, drawn) : drawn}</React.Fragment>
      })}
      {more && <ActionMenuButton trigger={more} scope={scope} onRun={onRun} label={words.more} />}
    </span>
  )
}

/** A row's ⋮: its ColumnActions (sections, submenus, per-row disabled with reason, confirm). */
export function RowActionsMenu({ nodes, scope, onRun }: { nodes: ActionNode[]; scope: ActionScope; onRun: RunNode }) {
  if (nodes.length === 0) return null
  return <ActionMenuButton trigger={{ label: tx('rowActions'), children: nodes }} scope={scope} onRun={onRun} icon={KebabHorizontalIcon} ariaLabel={tx('rowActions')} />
}

/**
 * A row made only of buttons (a dialog's footer, a form's button row): one bar whose buttons beyond
 * the room it has go under "More" — the content buttons' rule (an action runs when claimed).
 */
export function ButtonRow({ buttons, state, data, wrap }: {
  buttons: Dict[]; state: Dict; data?: unknown; wrap?: (button: Dict, drawn: React.ReactElement) => React.ReactNode
}) {
  const controller = useController()
  const ctx = { state, data }
  const onRun = useActionRunner(ctx, (actionId, parameters) => {
    if (controller.claimsButtonAction(actionId)) void controller.runAction(actionId, parameters)
  })
  return <ActionBar buttons={buttons} ctx={ctx} scope={actionScopeOf(ctx)} onRun={onRun} measure="parent" claimed wrap={wrap} />
}
