import React from 'react'
import { Breadcrumbs, IconButton, PageHeader, Stack, Text } from '@kit'
import { followNavigation, linkHref, type NavigationEvent } from '@mr/shell/newTab'
import { ArrowLeftIcon } from '@kit/icons'
import type { HeaderTone } from '@rn/core/headerTones'

/**
 * What a page header shows, decided by PageRenderer (the shared logic: what the wire asks for, the
 * COMPACT chrome, a nested page) — drawn by PageHeaderMarkup, the one piece a design system with a
 * different header structure (Fiori's object page header) overrides.
 */
export interface HeaderParts {
  level: number
  /** The top-level page's header is the page's banner landmark. */
  banner: boolean
  /** A page inside another (an island, an overlay's content): a kit may draw it plainer. */
  nested: boolean
  label?: string
  /** `switcher`: a record crumb's level switcher (navigation in depth §7), drawn right after it —
   *  `withLabel` when the design system's breadcrumb cannot hold it and it is drawn apart. */
  crumbs: { label: string; route: string; routeLabel: string; switcher?: (withLabel: boolean) => React.ReactNode }[]
  onCrumb: (route: string, label: string) => void
  overline: string
  back: { label: string; onPress: () => void } | null
  /** The avatar or the icon before the title. */
  visual: React.ReactNode
  heading: 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
  /** The title's id, when something is labelled by it (a listing that is the page). */
  titleId?: string
  title: string
  placeholder: string
  hasTitleArea: boolean
  /** Status, badges and the record switcher after the title. */
  trailing: React.ReactNode
  /** Peer arrows and the toolbar. */
  actions: React.ReactNode
  /** The same actions split for a footer bar: what commits or abandons the edit (null when the page has no save-like action)… */
  commitActions?: React.ReactNode
  /** …and the rest (peer arrows included). */
  otherActions?: React.ReactNode
  subtitle: string
  timestamp: string
  /** The header widgets (HeaderSupplier), each drawn. */
  widgets: React.ReactNode[] | null
  /** The key facts (KPIs) as label / value. */
  facts: { label: string; value: string; tone?: HeaderTone }[]
  hasDescription: boolean
}

/** Primer's PageHeader: context (crumbs, overline), title area, actions, description. */
export function PageHeaderMarkup(p: HeaderParts) {
  return (
    <PageHeader role={p.banner ? 'banner' : undefined} aria-label={p.label}
      className={p.nested ? 'mateu-page-header_nested' : undefined}>
      {(p.crumbs.length > 0 || p.overline) && (
        <PageHeader.ContextArea hidden={false}>
          <Stack gap="condensed">
            {p.crumbs.length > 0 && (
              <Breadcrumbs>
                {p.crumbs.map((c, i) => {
                  const item = (
                    // a crumb is a link to its level (open in a new tab like any navigation)
                    <Breadcrumbs.Item key={i} href={c.route ? linkHref(c.route) ?? '#' : undefined} selected={i === p.crumbs.length - 1 && !c.route}
                      onClick={(e: React.MouseEvent) => {
                        if (!c.route) { e.preventDefault(); return }
                        followNavigation(e as unknown as NavigationEvent, linkHref(c.route), () => p.onCrumb(c.route, c.routeLabel))
                      }}>
                      {c.label}
                    </Breadcrumbs.Item>
                  )
                  // the crumb and its switcher share one list item (a button cannot live in the link)
                  return c.switcher ? <React.Fragment key={i}>{item}{c.switcher(false)}</React.Fragment> : item
                })}
              </Breadcrumbs>
            )}
            {p.overline && <span className="mateu-page-overline">{p.overline}</span>}
          </Stack>
        </PageHeader.ContextArea>
      )}
      {p.hasTitleArea && (
        <PageHeader.TitleArea variant={p.level === 0 ? 'medium' : 'subtitle'}>
          {p.back && (
            <PageHeader.LeadingAction>
              <IconButton icon={ArrowLeftIcon} aria-label={p.back.label} variant="invisible" onClick={p.back.onPress} />
            </PageHeader.LeadingAction>
          )}
          {p.visual && <PageHeader.LeadingVisual>{p.visual}</PageHeader.LeadingVisual>}
          <PageHeader.Title as={p.heading}>
            {p.titleId && p.title ? <span id={p.titleId}>{p.title}</span> : p.title || (p.placeholder ? <span className="mateu-page-title-placeholder">{p.placeholder}</span> : null)}
          </PageHeader.Title>
          {p.trailing && (
            <PageHeader.TrailingVisual>
              <Stack direction="horizontal" gap="condensed" align="center" wrap="wrap">{p.trailing}</Stack>
            </PageHeader.TrailingVisual>
          )}
        </PageHeader.TitleArea>
      )}
      {p.actions && <PageHeader.Actions>{p.actions}</PageHeader.Actions>}
      {p.hasDescription && (
        <PageHeader.Description>
          <Stack gap="condensed">
            {p.subtitle && <Text className="mateu-page-subtitle">{p.subtitle}</Text>}
            {p.timestamp && <Text className="mateu-page-timestamp">{p.timestamp}</Text>}
            {p.widgets && <Stack direction="horizontal" gap="normal" wrap="wrap" align="center" className="mateu-page-widgets">{p.widgets}</Stack>}
            {p.facts.length > 0 && (
              <div className="mateu-page-facts">
                {p.facts.map((f, i) => (
                  <div key={i} className="mateu-page-fact">
                    <span className="mateu-page-fact-label">{f.label}</span>
                    <span className="mateu-page-fact-value" data-tone={f.tone}>{f.value}</span>
                  </div>
                ))}
              </div>
            )}
          </Stack>
        </PageHeader.Description>
      )}
    </PageHeader>
  )
}
