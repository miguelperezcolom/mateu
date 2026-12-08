import React from 'react'
import { Button } from '@kit'
import { KebabHorizontalIcon } from '@kit/icons'
import type { MateuSession, NavTarget } from '@rn/core/MateuSession'
import type { HeaderAction } from '@rn/core/embeddedAppExtras'
import { appScopeOf, headerActionNode, itemConfirmation, runConfirmed, triggerState, type ActionNode } from '@rn/core/actionMenus'
import { ActionMenuButton, menuWords } from '../../render/actions/ActionMenus'
import { runAndApply, type AppTarget } from '@mr/shell/appLevel'
import { tx } from '@mr/i18n/texts'

/**
 * The app's header actions (AppActionsSupplier → AppDto.contextActions): buttons on the header, an
 * action with children a menu whose children dispatch. Run APP-LEVEL; the answer applies to the
 * screen on view (sections, submenus, enabledWhen/visibleWhen over appState/appData, disabled
 * reasons and `confirm` — render/actions/ActionMenus); one that names a `route` (YAML `headerActions: {label, route}`) navigates there like
 * a menu entry. On a narrow header they all fold, on a wide one the plain ones beyond three fold into a "More" menu.
 */
type Routed = HeaderAction & { route?: string | null }
export function HeaderActions({ session, app, actions, narrow, onNavigate }: {
  session: MateuSession; app: AppTarget; actions: HeaderAction[]; narrow: boolean; onNavigate?: (t: NavTarget) => void
}) {
  // header actions see the app's state only (appState / appData), never a screen's
  const scope = appScopeOf(session.appState as Record<string, unknown> | undefined)
  const usable = (actions as Routed[])
    .filter((a) => a && (a.actionId || (a.route && onNavigate) || (a.children ?? []).length > 0))
    .filter((a) => triggerState(headerActionNode(a as never), scope).visible)
  if (usable.length === 0) return null
  // `confirm` first, then run app-level or open the route like a menu entry
  const onRun = (node: ActionNode, confirm: string | null) => {
    void runConfirmed(confirm, (q) => session.confirmAction(itemConfirmation(q, node as never, menuWords())), () => {
      if (node.actionId) void runAndApply(session, app, node.actionId)
      else if (node.route && onNavigate) onNavigate({ label: node.label ?? '', route: node.route, consumedRoute: '', serverSideType: '' })
    })
  }
  // wide: up to three plain actions and every menu on the bar, the rest under "More"; narrow: all under "More"
  const menus = usable.filter((a) => (a.children ?? []).length > 0)
  const plain = usable.filter((a) => !menus.includes(a))
  const inline = narrow ? [] : usable.filter((a) => plain.slice(0, 3).includes(a) || menus.includes(a))
  const more = narrow ? usable : plain.slice(3)

  return (
    <>
      {inline.map((a, i) => {
        const node = headerActionNode(a as never)
        if ((a.children ?? []).filter(Boolean).length > 0) {
          return <ActionMenuButton key={`a${i}`} trigger={node} scope={scope} onRun={onRun} label={a.label ?? ''} size="small" />
        }
        const st = triggerState(node, scope)
        return (
          <Button key={`a${i}`} size="small" disabled={!st.enabled} title={st.reason ?? undefined} onClick={() => onRun(node, st.confirm)}>
            {a.label ?? a.actionId}
          </Button>
        )
      })}
      {more.length > 0 && (
        <ActionMenuButton
          trigger={{ label: tx('moreActions'), children: more.map((a) => headerActionNode(a as never)) }}
          scope={scope} onRun={onRun} icon={KebabHorizontalIcon} ariaLabel={tx('moreActions')}
        />
      )}
    </>
  )
}
