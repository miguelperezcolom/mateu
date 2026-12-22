import React from 'react'
import { Breadcrumbs, BreadcrumbsItem, Label as Ui5Label, Text as Ui5Text, Title } from '@ui5/webcomponents-react'
import { followNavigation, linkHref, type NavigationEvent } from '@mr/shell/newTab'
import '@ui5/webcomponents-icons/dist/nav-back.js'
import { IconButton, Stack, sapIcon } from '@kit'
import type { HeaderParts } from '@mr/views/render/page/PageHeaderMarkup'

const NavBackIcon = sapIcon('nav-back')

/**
 * A Fiori object page header: breadcrumbs and the overline above; the way back, the avatar, the
 * title (or its dimmed placeholder), the status, badges and record switcher, then the header actions
 * on one row; subtitle, timestamp, header widgets and the key facts as label/value pairs below.
 */
export function PageHeaderMarkup(p: HeaderParts) {
  return (
    <header className={'mateu-object-header' + (p.level > 0 ? ' mateu-object-header--nested' : '')} role={p.banner ? 'banner' : undefined} aria-label={p.label}>
      {p.crumbs.length > 0 && <HeaderCrumbs crumbs={p.crumbs} onCrumb={p.onCrumb} />}
      {p.overline && <span className="mateu-page-overline">{p.overline}</span>}
      {(p.hasTitleArea || p.actions) && (
        <div className="mateu-object-header__title-row">
          {p.back && <IconButton icon={NavBackIcon} aria-label={p.back.label} variant="invisible" onClick={p.back.onPress} />}
          {p.visual && <span className="mateu-object-header__visual">{p.visual}</span>}
          {(p.title || p.placeholder) && (
            <Title level={p.heading.toUpperCase() as 'H2'} size={p.level === 0 ? 'H3' : 'H4'} wrappingType="Normal" className="mateu-object-header__title">
              {p.title || <span className="mateu-page-title-placeholder">{p.placeholder}</span>}
            </Title>
          )}
          {p.trailing && <span className="mateu-object-header__status">{p.trailing}</span>}
          {p.actions && <div className="mateu-object-header__actions">{p.actions}</div>}
        </div>
      )}
      {p.hasDescription && (
        <div className="mateu-object-header__content">
          {p.subtitle && <Ui5Text className="mateu-page-subtitle">{p.subtitle}</Ui5Text>}
          {p.timestamp && <Ui5Text className="mateu-page-timestamp">{p.timestamp}</Ui5Text>}
          {p.widgets && <Stack direction="horizontal" gap="normal" wrap="wrap" align="center" className="mateu-page-widgets">{p.widgets}</Stack>}
          {p.facts.length > 0 && (
            <div className="mateu-page-facts">
              {p.facts.map((f, i) => (
                <div key={i} className="mateu-page-fact">
                  <Ui5Label showColon>{f.label}</Ui5Label>
                  <Ui5Text className="mateu-page-fact-value" data-tone={f.tone}>{f.value}</Ui5Text>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </header>
  )
}

export type { HeaderParts }

/**
 * The trail as Fiori breadcrumbs. A ui5-breadcrumbs item holds text only: a record crumb's level
 * switcher (navigation in depth §7) goes right after the breadcrumbs — named by its crumb when it is
 * not the last one. Also the list report's (ListingFrame).
 */
export function HeaderCrumbs({ crumbs, onCrumb }: Pick<HeaderParts, 'crumbs' | 'onCrumb'>) {
  return (
    <div className="mateu-object-header__crumbs">
      <Breadcrumbs design="Standard"
        onItemClick={(e: CustomEvent<{ item: HTMLElement }>) => {
          const c = crumbs[Number(e.detail.item.getAttribute('data-index'))]
          if (!c?.route) { e.preventDefault(); return }
          // the item is a real <a href> (modifiers in the event's detail): a plain click opens the
          // level here, Ctrl/⌘, a middle click or "Open link in new tab" are the browser's
          followNavigation(Object.assign(e, { mateuAnchor: true }) as unknown as NavigationEvent, linkHref(c.route), () => onCrumb(c.route, c.routeLabel))
        }}>
        {crumbs.map((c, i) => <BreadcrumbsItem key={i} data-index={i} href={c.route ? linkHref(c.route) ?? '#' : undefined}>{c.label}</BreadcrumbsItem>)}
      </Breadcrumbs>
      {crumbs.map((c, i) => (c.switcher ? <React.Fragment key={i}>{c.switcher(i !== crumbs.length - 1)}</React.Fragment> : null))}
    </div>
  )
}
