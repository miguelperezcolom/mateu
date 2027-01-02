import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Banner, Label, Stack } from '@kit'
import { interpolate } from '@rn/core/expressions'
import type { PageBanner } from '@rn/core/MateuViewController'
import { useController, useEmbeddedChrome } from '@mr/render/ViewHost'
import { usePageFabs, type FabLike } from '@mr/shell/fabs'
import { ComponentRenderer } from './ComponentRenderer'
import { labelVariantOf } from './looks'
import { WireIcon } from './catalogue/display/shared'
import { keyFigureText } from '@rn/core/keyFigure'
import { headerToneOf } from '@rn/core/headerTones'
import { bulkBarActionIds, withoutBulkActions } from '@rn/core/bulkBar'
import { HeaderButton, HeaderButtons, isCommitButton, splitToolbar, useHeaderPress } from './page/HeaderButtons'
import { PageStatus, PeerNav, RecordSwitcherControl, useAutoPeerNav, useHeaderNavigate } from './page/HeaderExtras'
import { usePageLayout } from './page/PageToc'
import { PageHeaderMarkup, type HeaderParts } from './page/PageHeaderMarkup'
import { PageFrame } from './page/PageFrame'
import { SectionTabs } from './page/SectionTabs'
import { splitSections } from '@rn/core/pageSections'
import { sectionsOf, showsToc } from '@mr/page/toc'
import { isSectionEmptied } from '@infra/ui/hiddenSection.ts'
import { ruledHidden } from '@rn/core/ruledHidden'
import './page/page.css'
import { tx } from '@mr/i18n/texts'
import { pageTrailCrumbs, trailOf } from '@rn/core/trailCrumbs'
import { crumbIndexOfLevel, recentOfPage, switchableLevels } from '@rn/core/levelSwitcher'
import { LevelSwitcher } from './page/LevelSwitcher'
import { webLevelRecents } from './listing/collections'

export { ActionButton } from './page/HeaderButtons'

type Dict = Record<string, unknown>
type Ctx = { state: Dict; data?: unknown; appState?: unknown }

const HEADING = ['h2', 'h3', 'h4', 'h5', 'h6'] as const

/**
 * A Page or a Form — the whole Mateu page contract (PageDto / FormDto) in Primer's grammar:
 * PageHeader (crumbs and the overline as its context; the way back, the avatar, the title — or its
 * dimmed placeholder —, the status, badges and the record switcher in the title area; the header
 * widgets, peer arrows, Cancel-like buttons apart and the toolbar — groups and split buttons — as its
 * actions; subtitle, timestamp and facts as its description), then the banners (static and the ones
 * an action returned), the content — with the @Toc index beside it, the header pinned and the
 * sticky sections stacked under it —, the bottom buttons and the footer.
 */
export function PageRenderer({ component, metadata, state, data }: { component: Dict; metadata: Dict; state: Dict; data?: unknown }) {
  const controller = useController()
  const ctx: Ctx = { state, data, appState: controller.session.appState }
  // a micro frontend's declared chrome: NONE = no header, COMPACT = its actions only, PAGE = no trail
  const chrome = useEmbeddedChrome()
  const level = Math.max(0, Number(metadata['level'] ?? 0) || 0)
  const noHeader = metadata['noHeader'] === true
  const readOnly = metadata['readOnly'] === true
  const children = (component['children'] as unknown[] | undefined) ?? []
  const buttons = ((metadata['buttons'] as Dict[] | undefined) ?? []).filter((b) => b && b['label'])
  const footer = (metadata['footer'] as unknown[] | undefined) ?? []
  const compactDensity = /--mateu-compact\s*:\s*1/.test(String(component['style'] ?? ''))
  // the page's floating buttons join the ONE floating column of the global layer (a page in an
  // overlay or an island has none of its own on screen)
  usePageFabs(controller.windowless ? [] : (metadata['fabs'] as FabLike[] | undefined), (id) => void controller.runAction(id), (l) => interpolate(l, ctx))

  // @Toc: tri-state, the page's own section cards (a top-level page only)
  // a section whose fields rules hid is neither drawn nor listed
  const ruled = ruledHidden(controller.fieldAttributes as never, state, data)
  const ruledKey = Object.keys(ruled).sort((a, b) => a.localeCompare(b)).join('|')
  const sections = useMemo(() => sectionsOf(children, (s) => isSectionEmptied(s as never, ruled)), [children, ruledKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const toc = level === 0 && !controller.windowless && showsToc(metadata['toc'], sections)
  const rootRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const { active, jump } = usePageLayout(rootRef, headerRef, { toc, count: sections.entries.length, layoutKey: children })

  const headerOf = usePageHeader({ component, metadata, ctx, level, compact: chrome === 'COMPACT', noCrumbs: !!chrome, noHeader, readOnly })
  const hidden = chrome === 'NONE' && level === 0
  const header = hidden ? null : headerOf.parts ? <PageHeaderMarkup {...headerOf.parts} /> : headerOf.row

  return (
    <PageFrame
      rootRef={rootRef} headerRef={headerRef} level={level} compactDensity={compactDensity}
      top={level === 0 && !controller.windowless}
      header={header} headerParts={hidden ? null : headerOf.parts}
      toc={toc} tocEntries={sections.entries} activeSection={active} onJump={jump}
      banners={<Banners metadata={metadata} state={state} data={data} />}
      content={[
        chrome === 'NONE' ? null : <SectionTabs key="sections" toolbar={(metadata['toolbar'] as Dict[] | undefined) ?? []} label={interpolate(String(metadata['title'] ?? ''), ctx)} ctx={ctx} />,
        ...children.map((child, i) => <ComponentRenderer key={i} component={child} state={state} data={data} />),
      ]}
      buttons={!readOnly && buttons.length > 0 ? buttons.map((b, i) => <HeaderButton key={i} button={b} ctx={ctx} />) : null}
      footer={footer.length > 0 ? footer.map((f, i) => <ComponentRenderer key={i} component={f} state={state} data={data} />) : null}
    />
  )
}

/**
 * What the page header shows: its parts (PageHeaderMarkup draws them; a design system that frames
 * the whole page around its header — Fiori's dynamic page — takes them as they are), or, for a header
 * with no title area (noHeader, COMPACT chrome), the row of widgets and actions it is.
 */
function usePageHeader({ component, metadata, ctx, level, compact, noCrumbs, noHeader, readOnly }: {
  component: Dict; metadata: Dict; ctx: Ctx; level: number; compact: boolean; noCrumbs: boolean; noHeader: boolean; readOnly: boolean
}): { parts: HeaderParts | null; row: React.ReactNode } {
  const controller = useController()
  const navigate = useHeaderNavigate()
  const run = useHeaderPress(ctx)
  const text = (v: unknown) => (typeof v === 'string' && v ? interpolate(v, ctx) : '')
  // COMPACT chrome keeps the actions only: the toolbar, the header widgets, the record navigation
  const full = !compact && !noHeader
  const title = full ? text(metadata['title']) : ''
  const placeholder = full && !title.trim() ? text(metadata['titlePlaceholder']) : ''
  const overline = full ? text(metadata['overline']) : ''
  const subtitle = full ? text(metadata['subtitle']) : ''
  const timestamp = full ? text(metadata['timestamp']) : ''
  const badges = full ? ((metadata['badges'] as Dict[] | undefined) ?? []) : []
  const kpis = full ? ((metadata['kpis'] as Dict[] | undefined) ?? []) : []
  const avatar = full ? metadata['avatar'] : null
  const icon = full ? metadata['icon'] : null
  const status = full ? (metadata['status'] as Dict | null | undefined) : null
  const switcher = noHeader ? null : (metadata['switcher'] as Dict | null | undefined)
  const declaredPeerNav = metadata['peerNav'] as Dict | null | undefined
  // none declared: the automatic previous / next of a record reached from a collection
  const auto = useAutoPeerNav(declaredPeerNav, noHeader)
  const peerNav = declaredPeerNav ?? auto?.peerNav
  const onPeerSide = declaredPeerNav ? undefined : auto?.onSide
  const hasPeers = !!onPeerSide || (!!peerNav && !!(peerNav['prevRoute'] || peerNav['nextRoute']))
  const widgets = (metadata['header'] as unknown[] | undefined) ?? []
  // a listing that asks for a bulk bar (§4) draws its selection actions there, not in the page header
  const inBulkBars = bulkBarActionIds(component)
  const toolbarAll = withoutBulkActions(splitSections((metadata['toolbar'] as Dict[] | undefined) ?? []).rest.filter((b) => b && (b['label'] || (b['children'] as unknown[] | undefined)?.length)), inBulkBars)
  // the declared @Action buttons a read-only page does not offer
  const declared = readOnly ? [] : withoutBulkActions(((metadata['actions'] as Dict[] | undefined) ?? []).filter((a) => a && a['label']), inBulkBars)
  // Back reads as a chevron before the title — only where there IS a title area to put it in
  const { back, nav, actions } = splitToolbar([...toolbarAll, ...declared], !noHeader)
  // the trail: a top-level page's own, not inside a micro frontend
  const declaredCrumbs = (metadata['breadcrumbs'] as Dict[] | undefined) ?? []
  // declared breadcrumbs win; else the server's trail of the levels navigated (navigation in depth,
  // the rule of conformance/client/trail-crumbs.json, shared with React Native)
  const trail = declaredCrumbs.length > 0 || level > 0 ? [] : (trailOf(ctx.data).length ? trailOf(ctx.data) : trailOf(controller.rendered?.data))
  const trailCrumbList = trail.length === 0 ? [] : pageTrailCrumbs(trail, title, controller.session.chatApp.menu)
  const crumbs: Dict[] = metadata['noBreadcrumbs'] === true || noCrumbs || level > 0 ? []
    : declaredCrumbs.length > 0 ? declaredCrumbs
      : trailCrumbList.map((c) => (c.route ? { text: c.text, link: c.route, label: c.text } : { text: c.text }))
  // the switcher on a record crumb (navigation in depth §7): crumb ↔ trail level, the menu path in
  // place of the first level counted; a record page shown is a recent of its level
  const switchers = new Map<number, number>()
  if (declaredCrumbs.length === 0 && crumbs.length > 0) {
    for (const lvl of switchableLevels(trail)) {
      const at = crumbIndexOfLevel(trail.length, trailCrumbList.length, lvl)
      if (at >= 0) switchers.set(at, lvl)
    }
  }
  const pageRecent = controller.windowless ? null : recentOfPage(trail, title)
  useEffect(() => {
    if (pageRecent) webLevelRecents.note(pageRecent.key, pageRecent.route, pageRecent.label)
  }, [pageRecent?.key, pageRecent?.route, pageRecent?.label])
  const shownBadges = badges.filter((b) => text(String(b['text'] ?? b['label'] ?? '')).trim())

  const hasTitleArea = !!(title || placeholder || back || avatar || icon || shownBadges.length || switcher || (status && status['message']))
  const hasActions = hasPeers || nav.length > 0 || actions.length > 0
  // the header widgets (HeaderSupplier: facts, chips…) take their own row under the title: beside
  // it, Primer's actions area squeezed the title into a narrow column
  const hasDescription = !!(subtitle || timestamp || kpis.length || widgets.length)
  if (!hasTitleArea && !hasActions && !hasDescription && !crumbs.length && !overline) return { parts: null, row: null }
  const hasTitleRow = hasTitleArea || !!crumbs.length || !!overline

  const Heading = HEADING[Math.min(level, HEADING.length - 1)]
  // the edit's commit (save-like actions + the Cancel-like ones) apart from the rest — a design system
  // with a footer bar draws them there; only when the page HAS a save-like action
  const commit = actions.filter(isCommitButton)
  const commitActions = commit.length > 0 ? <HeaderButtons nav={nav} actions={commit} ctx={ctx} /> : null
  const rest = actions.filter((a) => !commit.includes(a))
  const otherActions = commit.length > 0 && (hasPeers || rest.length > 0) ? (
    <Stack direction="horizontal" gap="condensed" wrap="wrap" align="center">
      {hasPeers && <PeerNav peerNav={peerNav!} ctx={ctx} onSide={onPeerSide} />}
      <HeaderButtons nav={[]} actions={rest} ctx={ctx} />
    </Stack>
  ) : null
  const actionsNode = hasActions && (
    <Stack direction="horizontal" gap="condensed" wrap="wrap" align="center">
      {hasPeers && <PeerNav peerNav={peerNav!} ctx={ctx} onSide={onPeerSide} />}
      <HeaderButtons nav={nav} actions={actions} ctx={ctx} />
    </Stack>
  )

  // a header with no title area (noHeader, COMPACT chrome): the widgets and actions on one row
  if (!hasTitleRow) {
    return { parts: null, row: (
      <Stack direction="horizontal" justify="end" gap="condensed" wrap="wrap" align="center">
        {widgets.map((w, i) => <ComponentRenderer key={`w${i}`} component={w} state={ctx.state} data={ctx.data} />)}
        {actionsNode}
      </Stack>
    ) }
  }

  return { row: null, parts: {
      level,
      banner: level === 0 && !controller.windowless,
      nested: level > 0 || controller.windowless,
      label: title || placeholder || undefined,
      crumbs: crumbs.map((c, i) => {
        const label = text(String(c['label'] ?? c['text'] ?? ''))
        const switched = switchers.get(i)
        return {
          label, route: String(c['link'] ?? c['route'] ?? ''), routeLabel: String(c['label'] ?? ''),
          switcher: switched === undefined ? undefined
            : (withLabel: boolean) => <LevelSwitcher trail={trail} index={switched} label={label} withLabel={withLabel} />,
        }
      }),
      onCrumb: (route, label) => void navigate(route, label),
      overline: overline,
      back: back ? { label: interpolate(String(back['label'] ?? tx('back')), ctx), onPress: run(back).onPress } : null,
      visual: avatar || icon ? (avatar ? <ComponentRenderer component={avatar} state={ctx.state} data={ctx.data} /> : <WireIcon token={icon} size={24} />) : null,
      heading: Heading,
      title: title,
      placeholder: placeholder,
      hasTitleArea: hasTitleArea,
      trailing: (shownBadges.length > 0 || switcher || status) ? (
        <>
          {status && <PageStatus status={status} ctx={ctx} />}
          {shownBadges.map((b, i) => <Label key={i} variant={labelVariantOf(b)} size={b['small'] === true ? 'small' : undefined}>{text(String(b['text'] ?? b['label'] ?? ''))}</Label>)}
          {switcher && <RecordSwitcherControl switcher={switcher} ctx={ctx} />}
        </>
      ) : null,
      actions: actionsNode || null,
      commitActions,
      otherActions,
      subtitle: subtitle,
      timestamp: timestamp,
      widgets: widgets.length > 0 ? widgets.map((w, i) => <ComponentRenderer key={`w${i}`} component={w} state={ctx.state} data={ctx.data} />) : null,
      facts: kpis.map((k) => ({ label: text(String(k['title'] ?? '')), value: keyFigureText({ text: text(String(k['text'] ?? '')), dataType: k['dataType'], locale: text(String(k['locale'] ?? '')) }, document.documentElement.lang || undefined), tone: headerToneOf(k['tone']) })),
      hasDescription: hasDescription,
  } }
}

/**
 * @Banner (theme, closeable, timeoutSeconds) + the banners an action returned (replace or append —
 * the core keeps them, and drops them on navigation): Primer Banners under the header.
 */
function Banners({ metadata, state, data }: { metadata: Dict; state: Dict; data?: unknown }) {
  const controller = useController()
  const statics = (metadata['banners'] as PageBanner[] | undefined) ?? []
  const fromActions = controller.actionBanners
  const all = useMemo(() => [
    ...statics.map((b, i) => ({ b, key: `s${i}` })),
    ...fromActions.map((b, i) => ({ b, key: `a${i}:${b.title ?? ''}:${b.description ?? ''}` })),
  ], [statics, fromActions])
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  // a new set of action banners is a new message: what was closed before does not hide it
  useEffect(() => setDismissed((d) => new Set([...d].filter((k) => k.startsWith('s')))), [fromActions])
  useEffect(() => {
    const timers = all
      .filter(({ b }) => (b.timeoutSeconds ?? 0) > 0)
      .map(({ b, key }) => setTimeout(() => setDismissed((d) => new Set(d).add(key)), (b.timeoutSeconds ?? 0) * 1000))
    return () => timers.forEach(clearTimeout)
  }, [all])
  const visible = all.filter(({ key }) => !dismissed.has(key))
  if (visible.length === 0) return null
  return (
    <Stack gap="condensed" className="mateu-page-banners">
      {visible.map(({ b, key }) => {
        const theme = String(b.theme ?? 'info').toLowerCase()
        const variant = theme === 'danger' || theme === 'error' ? 'critical' : theme === 'warning' ? 'warning' : theme === 'success' ? 'success' : 'info'
        const title = interpolate(String(b.title ?? ''), { state, data })
        return (
          <Banner
            key={key}
            title={title || tx('toastInfo')}
            hideTitle={!title}
            description={b.description ? interpolate(b.description, { state, data }) : undefined}
            variant={variant}
            onDismiss={b.hasCloseButton ? () => setDismissed((d) => new Set(d).add(key)) : undefined}
          />
        )
      })}
    </Stack>
  )
}
