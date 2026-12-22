import React from 'react'
import { Dialog, IconButton, Text } from '@kit'
import { DeviceMobileIcon, FoldIcon, MoonIcon, SunIcon, ThreeBarsIcon, UnfoldIcon } from '@kit/icons'
import type { MateuSession, NavTarget } from '@rn/core/MateuSession'
import type { HeaderAction } from '@rn/core/embeddedAppExtras'
import type { HeaderValue } from '@rn/core/appShellExtras'
import { ContextPickers } from './header/ContextPickers'
import { HeaderActions } from './header/HeaderActions'
import { NotificationBell } from './header/NotificationBell'
import { OfflineIndicator } from './offline/OfflineSlots'
import { HeaderValues } from './header/LiveHeader'
import { UserMenu } from './header/UserMenu'
import { ConnectAi } from './header/AgentPush'
import { CardsDialog, SideNav, TabsNav, TilesHub, TopNav } from './header/MenuNav'
import { firstLeaf, isGroup, menuLinkProps, sectionsHandlers, visibleItems, type MenuHandlers, type MenuItem } from '@mr/shell/menu'
import { isCardsGroup } from '@rn/renderer/menuCards'
import { ShellBand, useAppShell } from './appShellState'
import './header/header.css'
import { tx } from '@mr/i18n/texts'

type Dict = Record<string, unknown>

/**
 * An App shell in Primer's own grammar (github.com's header): the app's name, its menu, and on the
 * right the app-wide controls — header values, @AppContext pickers, header actions, the
 * sync indicator (an app that works offline), the notification bell, the theme toggle, the signed-in user. The menu follows the app's variant:
 * a side NavList (HAMBURGER_MENU — togglable —, MENU_ON_LEFT, RAIL), a bar of links and dropdowns
 * (MENU_ON_TOP), tabs (TABS), the sections behind ☰ with the current one's entries as tabs — its
 * sub-groups as dropdowns — (HAMBURGER_SECTIONS), or a bar whose groups open a page of tiles (TILES). A MEDIATOR shell (a
 * crud's own) and a chromeless app draw no chrome. Below 768px every menu folds behind ☰.
 */
export function AppShell({ session, app, current, onNavigate, children }: {
  session: MateuSession
  app: Dict
  current: NavTarget | null
  onNavigate: (target: NavTarget) => void
  children: React.ReactNode
}) {
  const s = useAppShell({ session, app, current, onNavigate })
  const { narrow, color, density, layout, target, agentMeta, themeToggle, menu, paneOpen, drawer, setDrawer, setQr, cards, setCards, hub, setHub, menuSearch, navigate, h, homeHref, onHomeClick, title, subtitle, logo, section, onStart } = s

  if (layout === 'bare') {
    return <main id="mateu-main" tabIndex={-1} className="mateu-app-main mateu-app-main--bare">{children}</main>
  }

  const sidePane = layout === 'side' && !narrow && menu.length > 0 && paneOpen
  const burger = menu.length > 0 && (narrow || layout === 'sections' || (layout === 'side' && app['variant'] === 'HAMBURGER_MENU'))

  return (
    <div className={`mateu-app mateu-app--${layout}`} data-variant={String(app['variant'] ?? '')}>
      <header className="mateu-app-header">
        {burger && (
          <IconButton icon={ThreeBarsIcon} variant="invisible" aria-label={layout === 'sections' ? tx('sections') : tx('menu')}
            aria-expanded={!narrow && layout === 'side' ? paneOpen : drawer} onClick={onStart} />
        )}
        <a className="mateu-app-brand" href={homeHref} onClick={onHomeClick} aria-label={`${title}, ${tx('home')}`}>
          {logo && <img src={logo} alt="" className="mateu-app-logo" />}
          <span className="mateu-app-title">{title}</span>
          {subtitle && !narrow && layout !== 'top' && layout !== 'tiles' && <Text size="small" className="mateu-header-muted mateu-app-subtitle">{subtitle}</Text>}
        </a>
        {!narrow && (layout === 'top' || layout === 'tiles') && (
          <TopNav menu={menu} h={h} hub={layout === 'tiles' ? hub : undefined}
            onHub={layout === 'tiles' ? (g) => setHub(g) : undefined} />
        )}
        <div className="mateu-app-controls">
          {!narrow && <HeaderValues session={session} declared={app['headerValues'] as HeaderValue[] | undefined} />}
          {!narrow && <ContextPickers session={session} app={target} selectors={(app['contextSelectors'] as never[] | undefined) ?? []} />}
          <HeaderActions session={session} app={target} actions={(app['contextActions'] as HeaderAction[] | undefined) ?? []} narrow={narrow} onNavigate={navigate} />
          <OfflineIndicator session={session} />
          {app['notificationsEnabled'] === true && <NotificationBell session={session} app={{ ...app, ...target }} onNavigate={navigate} />}
          {themeToggle && color && (
            <IconButton icon={color.resolved === 'dark' ? SunIcon : MoonIcon} variant="invisible" size="small"
              aria-label={color.resolved === 'dark' ? tx('lightMode') : tx('darkMode')} onClick={color.toggle} />
          )}
          {/* @App(densityToggle): the "Compact view" switch, beside the theme toggle */}
          {density.offered && (
            <IconButton icon={density.compact ? UnfoldIcon : FoldIcon} variant="invisible" size="small"
              aria-label={tx('compactView')} aria-pressed={density.compact} onClick={density.toggle} />
          )}
          <ConnectAi session={session} app={agentMeta} />
          {app['mobileQr'] === true && (
            <IconButton icon={DeviceMobileIcon} variant="invisible" size="small" aria-label={tx('openOnMobile')} aria-haspopup="dialog" onClick={() => setQr(true)} />
          )}
          <UserMenu app={app} />
        </div>
      </header>
      <ShellBand session={session} app={app} s={s} />
      {layout === 'tabs' && menu.length > 1 && !narrow && <TabsNav items={menu} h={h} />}
      {layout === 'sections' && section && (
        <div className="mateu-section-band">
          <SectionName section={section} h={h} />
          <SectionNav items={visibleItems(section.submenus)} h={h} label={section.label ?? tx('sections')} />
        </div>
      )}
      <div className="mateu-app-body">
        {sidePane && (
          <aside className={'mateu-app-pane' + (app['variant'] === 'RAIL' ? ' mateu-app-pane--rail' : '')} aria-label={tx('mainMenu')}>
            <SideNav menu={menu} h={h} searchable={menuSearch} />
          </aside>
        )}
        <main id="mateu-main" tabIndex={-1} className="mateu-app-main">
          {hub ? <TilesHub group={hub} h={h} /> : children}
        </main>
      </div>
      {drawer && (
        <Dialog title={layout === 'sections' && !narrow ? tx('sections') : title} onClose={() => setDrawer(false)} position="left" width="medium">
          {layout === 'sections' && !narrow
            ? <SideNav menu={menu.map((m) => ({ ...m, submenus: [] }))} h={sectionsHandlers(menu, h)} label={tx('sections')} />
            : <SideNav menu={menu} h={h} searchable={menuSearch} />}
        </Dialog>
      )}
      {cards && <CardsDialog group={cards} h={h} baseUrl={session.api.baseUrl} onClose={() => setCards(null)} />}
    </div>
  )
}

/** The current section's name on the band: a link to its first entry. */
function SectionName({ section, h }: { section: MenuItem; h: MenuHandlers }) {
  const leaf = firstLeaf(section)
  if (!leaf) return <span className="mateu-section-name">{section.label}</span>
  return <a className="mateu-section-name" {...menuLinkProps(leaf, h)}>{section.label}</a>
}

/**
 * HAMBURGER_SECTIONS' second level: the current section's entries. Flat ones are Primer's
 * UnderlineNav; a section holding sub-groups gets the same bar with each group as a dropdown
 * (an UnderlineNav item cannot open one). Kept here, not exported from MenuNav: a renderer's
 * MenuNav override must export everything the shared one does, so every entry of the section is reachable from the band
 * — Archive › Yearly — like Vaadin's second band.
 */
function SectionNav({ items, h, label }: { items: MenuItem[]; h: MenuHandlers; label: string }) {
  const shown = items.filter((m) => !m.separator)
  if (shown.some((m) => isGroup(m) && !isCardsGroup(m))) {
    return <TopNav menu={shown} h={h} label={label} className="mateu-bandnav" />
  }
  return <TabsNav items={shown} h={h} label={label} />
}
