import { tileGridOf } from '@rn/core/tileGrid'
import { filledMarkdown } from '@infra/ui/markdownFill.ts'
import { trackCount } from '@rn/renderer/wireWidgets'
import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { ActionList, ActionMenu, Banner, Button, ButtonGroup, Heading, IconButton, Label, Link, ProgressBar, Spinner, Stack, Text } from '@kit'
import { AlertIcon, CheckCircleIcon, InfoIcon, StopIcon, TriangleDownIcon } from '@kit/icons'
import { Blankslate, SkeletonText, UnderlinePanels } from '@kit'
import { interpolate } from '@rn/core/expressions'
import { resolvedComponent } from '@rn/core/componentTexts'
import { formColumnsOf } from '@mr/render/formColumns'
import { StepNav } from './StepNav'
import { headingLevel, rowJustification } from '@rn/core/uxRules'
import { shortcutMatches } from '@rn/core/keyShortcuts'
import { actionScopeOf } from '@rn/core/actionMenus'
import { ActionTreeButton, ButtonRow, useActionRunner } from './actions/ActionMenus'
import { tabBadgeOf } from '@rn/core/headerTones'
import { buttonGroupMembers, splitButtonParts } from '@rn/core/buttonGroup'
import { tabHoldingField, tabPathIndex, tabPathRoute } from '@rn/core/tabRoutes'
import { tabPanelDrawn } from '@rn/core/recordEditing'
import { isHtmlText } from '@infra/ui/htmlText.ts'
import { sanitizeHtml } from '@mr/render/safeHtml'
import { modeForWidth } from '@infra/ui/adaptiveTabsMode.ts'
import { useController, ViewHost } from '@mr/render/ViewHost'
import { FieldRenderer } from './FieldRenderer'
import { PageRenderer } from './PageRenderer'
import { CrudRenderer } from './CrudRenderer'
import { buttonVariantOf, labelVariantOf } from './looks'
import { IMAGE_STYLE, LAYOUT_STYLE, markdownStyle, styleOf } from '@mr/render/styleOf'
import { Markdown } from '@mr/render/Markdown'
import { CodeView } from './CodeView'
import { isSectionEmptied } from '@infra/ui/hiddenSection.ts'
import { ruledHidden } from '@rn/core/ruledHidden'
import { octiconOrGenericOf } from './catalogue/display/shared'
import { CATALOGUE } from './catalogue'
import { RenderBoundary } from './RenderBoundary'
import { Element, MicroFrontend } from '@mr/render/Embedded'
import { Box } from './Box'
import { PageHeaderMarkup } from './page/PageHeaderMarkup'
import './notice.css'
import { progressBg, progressText } from '@mr/render/progressLook'
import { tx } from '@mr/i18n/texts'
import { AccordionGroup, AccordionPanel } from './AccordionPanel'
import { stampHost, type FiberLike } from './stampHost'
import { AccordionState } from '@mr/render/AccordionState'

type Dict = Record<string, unknown>

interface Props {
  component: unknown
  state: Dict
  data?: unknown
}

const meta = (c: unknown): Dict => (((c as Dict | null)?.['metadata'] as Dict | undefined) ?? {})
const childrenOf = (c: unknown): unknown[] => (((c as Dict | null)?.['children'] as unknown[] | undefined) ?? [])
const node = (v: unknown): Dict | null => (v && typeof v === 'object' ? (v as Dict) : null)

/**
 * One wire node → Primer. The wire types this renderer does not draw yet are an explicit
 * <mateu-unsupported> (what e2e/conformance.mjs counts), never a silent hole.
 */
export function ComponentRenderer({ component, state, data }: Props) {
  if (!component || typeof component !== 'object') return null
  const comp = component as Dict
  return <Ruled component={comp}><Node component={comp} state={state} data={data} /></Ruled>
}

/** A node a rule hid (by its id), or a section whose fields are all hidden, draws nothing. */
function Ruled({ component, children }: { component: Dict; children: React.ReactElement<{ state: Dict; data?: unknown }> }) {
  const controller = useController()
  const hidden = ruledHidden(controller.fieldAttributes as never, children.props.state, children.props.data)
  const id = String(component['id'] ?? '')
  return (id && id !== 'fieldId' && hidden[`${id}.hidden`]) || isSectionEmptied(component as never, hidden) ? null : children
}

function Node({ component: comp, state, data }: { component: Dict; state: Dict; data?: unknown }) {
  if (comp['type'] === 'ServerSide') return <Island component={comp} />
  return <ClientSide component={comp} state={state} data={data} />
}

/** A nested ServerSide node is an embedded island with its own controller (its state, its actions). */
function Island({ component }: { component: Dict }) {
  const host = useController()
  // the view it sits in: a validated action there posts this island when it takes part (_hostSave)
  return <ViewHost session={host.session} serverSideNode={component} embedded hostView={host} />
}


/** What a core drawer of a wire type gets (the switch's locals, worked out once). */
interface NodeProps {
  component: Dict
  m: Dict
  type: string
  state: Dict
  data?: unknown
  controller: ReturnType<typeof useController>
  ctx: { state: Dict; data?: unknown; appState: Dict }
  kids: (c?: unknown) => React.ReactNode[]
}
type Draw = (p: NodeProps) => React.ReactNode

/** The types whose drawer here interpolates its own texts too. */
const INTERPOLATED_AGAIN: ReadonlySet<string> = new Set(['ActionPanel', 'CalloutCard', 'Checklist', 'ComparisonCard',
  'DashboardPanel', 'Faq', 'FeatureGrid', 'Ledger', 'Meter', 'OfferCard', 'PricingTable', 'ProgressSteps', 'StatusList',
  'TaskProgress', 'Timeline', 'Tooltip'])

function ClientSide({ component: declared, state, data }: { component: Dict; state: Dict; data?: unknown }) {
  const controller = useController()
  const component = resolvedComponent(declared, { state, data, appState: controller.session.appState, appData: controller.session.appData }, INTERPOLATED_AGAIN)
  const m = meta(component)
  const type = String(m['type'] ?? '')
  const p: NodeProps = {
    component, m, type, state, data, controller,
    ctx: { state, data, appState: controller.session.appState },
    kids: (c: unknown = component) => childrenOf(c).map((child, i) => <ComponentRenderer key={i} component={child} state={state} data={data} />),
  }
  // data-mateu-id: the wire id, unless the backends' "no id" placeholder ("fieldId", which many share)
  const id = typeof component['id'] === 'string' && component['id'] && component['id'] !== 'fieldId' ? component['id'] : undefined
  const draw = CORE[type]
  if (draw) return <Stamp type={type} id={id}>{draw(p)}</Stamp>
  // the families drawn in catalogue/ (display, status, visualisation, structure)
  const Drawn = CATALOGUE[type]
  // each catalogue component contained: one that fails is a note in its place, not a dead screen
  // (display/status/visual load on demand: a placeholder line while the family's chunk arrives)
  // (the stamp inside the Suspense: it mounts with the drawn component, not with the placeholder line)
  if (Drawn) return <RenderBoundary compact><React.Suspense fallback={<SkeletonText />}><Stamp type={type} id={id}><Drawn component={component} metadata={m} state={state} data={data} /></Stamp></React.Suspense></RenderBoundary>
  // a type this renderer does not draw yet — said, never silently dropped
  return React.createElement('mateu-unsupported', { 'data-type': type || 'unknown' }, `Not drawn by this renderer yet: ${type || 'unknown'}`)
}

/**
 * `data-mateu-type` / `data-mateu-id` on the root element this node painted (stampHost.ts): the
 * renderer-neutral hook tests and recordings find a component by. No element of its own: it reads
 * its fiber after each commit of its parent's render — and, since a component can change its own
 * root later without its parent rendering (a notice drawn only once a cookie is read, a list that
 * swaps its placeholder for rows), again in the frame after any change of the page's elements.
 */
class Stamp extends React.Component<{ type: string; id?: string; children?: React.ReactNode }> {
  componentDidMount() { STAMPS.add(this); watchPage(); this.stamp() }
  componentDidUpdate() { this.stamp() }
  componentWillUnmount() { STAMPS.delete(this) }
  stamp() {
    stampHost((this as unknown as { _reactInternals?: FiberLike })._reactInternals, Stamp, this.props.type, this.props.id)
  }
  render() { return this.props.children ?? null }
}

/** The mounted stamps, re-applied once per frame after the page's elements change (childList only:
 * the attributes they set do not wake it). */
const STAMPS = new Set<Stamp>()
let pageWatcher: MutationObserver | null = null
let restampQueued = false
const watchPage = () => {
  if (pageWatcher || typeof MutationObserver === 'undefined' || typeof document === 'undefined' || !document.body) return
  pageWatcher = new MutationObserver(() => {
    if (restampQueued) return
    restampQueued = true
    requestAnimationFrame(() => { restampQueued = false; STAMPS.forEach((s) => s.stamp()) })
  })
  pageWatcher.observe(document.body, { childList: true, subtree: true })
}

/** A row of buttons is drawn as one bar (ButtonRow): each of its buttons still carries its data-mateu-type. */
const stampButtonsOf = (kids: unknown[]) => {
  const ids = new Map(kids.map((k) => [meta(k), (k as Dict)['id'] && (k as Dict)['id'] !== 'fieldId' ? String((k as Dict)['id']) : undefined] as const))
  const StampButton = (button: Dict, drawn: React.ReactElement) => <Stamp type="Button" id={ids.get(button)}>{drawn}</Stamp>
  return StampButton
}

const page: Draw = ({ component, m, state, data }) => <PageRenderer component={component} metadata={m} state={state} data={data} />

// the form's columns (the server inferred or was told how many): a responsive grid
const formLayout: Draw = ({ component, m, state, data }) => {
  const columns = Math.max(1, Number(m['maxColumns'] ?? m['columns'] ?? 1) || 1)
  // a dense header (@Section(dense)): its property cells flow as ONE grid, four a row wide (or the
  // section's columns), fewer when narrow — the rows the server grouped them in are not kept
  const cells = propertyCellsOf(component)
  if (cells) {
    return (
      <div className="mateu-property-cells" style={columns !== 4 ? { gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, max(10rem, calc((100% - ${columns - 1} * var(--base-size-24)) / ${columns}))), 1fr))` } : undefined}>
        {cells.map((cell, i) => <ComponentRenderer key={i} component={cell} state={state} data={data} />)}
      </div>
    )
  }
  // labelsAside (the dense back-office idiom, inferred or declared): label left in a 10rem column (or itemLabelWidth)
  const labelsAside = m['labelsAside'] === true
  return (
    <div className={`mateu-fluid-grid${labelsAside ? ' mateu-labels-aside' : ''}`} style={{
      ...(labelsAside && m['itemLabelWidth'] ? { '--mateu-label-width': String(m['itemLabelWidth']) } : {}),
      display: 'grid', gap: 'var(--stack-gap-normal)',
      gridTemplateColumns: formColumnsOf(columns),
    }}>
      {childrenOf(component).map((child, i) => (
        <div key={i} style={{ gridColumn: spanOf(child, columns), minWidth: 0 }}>
          <ComponentRenderer component={child} state={state} data={data} />
        </div>
      ))}
    </div>
  )
}

const ALIGN: Record<string, string> = { START: 'flex-start', CENTER: 'center', END: 'flex-end', STRETCH: 'stretch', BASELINE: 'baseline' }
const alignOf = (v: unknown): string | undefined => ALIGN[String(v ?? '').toUpperCase()]

// The wire types that are BLOCKS (a panel, a listing, a picture…) rather than a line of controls.
const BLOCK_TYPES = new Set([
  'VerticalLayout', 'HorizontalLayout', 'FormLayout', 'SplitLayout', 'TabLayout', 'AccordionLayout', 'ResponsiveGrid',
  'Container', 'FullWidth', 'Scroller', 'Card', 'FormSection', 'FormSubSection', 'Crud', 'Listing', 'Grid', 'Image',
  'Chart', 'Map', 'Calendar', 'Gantt', 'Kanban', 'Timeline', 'Scoreboard', 'DashboardLayout', 'DashboardPanel', 'MetricCard',
  'FoldoutLayout', 'HeroSection', 'EmptyState', 'Notice', 'CalloutCard', 'TaskQueue', 'PlanningBoard', 'MatrixGrid', 'ServerSide',
])
/** A row without a declared vertical alignment: a line of controls centres them (a button beside a
 *  text); a row holding a block puts every child at the top — centred, a short main column floated
 *  halfway down beside a tall panel (the template rows: item overview, collection detail). */
const rowAlignOf = (component: Dict, declared: unknown): string =>
  alignOf(declared) ?? (childrenOf(component).some((c) => BLOCK_TYPES.has(String(meta(c as Dict)['type'] ?? (c as Dict)['type'] ?? ''))) ? 'flex-start' : 'center')

/** A row / column's children, each wrapped in its share when the layout declares `flexGrows`. */
function stackKids({ component, m, state, data, kids }: NodeProps, direction: 'row' | 'column'): React.ReactNode[] {
  const grows = m['flexGrows']
  if (!Array.isArray(grows) || !grows.some((g) => typeof g === 'number' && g > 0)) return kids()
  return childrenOf(component).map((child, i) => {
    const g = typeof grows[i] === 'number' ? (grows[i] as number) : 0
    return (
      <div key={i} style={{ flexGrow: g, flexShrink: 1, flexBasis: g > 0 ? 0 : 'auto', minWidth: 0, ...(direction === 'column' ? { display: 'flex', flexDirection: 'column' } : {}) }}>
        <ComponentRenderer component={child} state={state} data={data} />
      </div>
    )
  })
}

/** A layout's gap: none when `spacing` is off, else its `spacingVariant` (xs…xl) on Primer's three steps. */
const gapOf = (m: Dict): 'none' | 'condensed' | 'normal' | 'spacious' => {
  if (m['spacing'] === false) return 'none'
  switch (m['spacingVariant']) {
    case 'xs': case 's': return 'condensed'
    case 'l': case 'xl': return 'spacious'
    default: return 'normal'
  }
}

// declared alignment / justification win over Stack's defaults (a toolbar row pushed to the end)
const vertical: Draw = (p) => (
  <Stack direction="vertical" gap={gapOf(p.m)}
    style={{ alignItems: alignOf(p.m['horizontalAlignment']), justifyContent: rowJustification(p.m['justification'] as string | undefined) ?? undefined, ...styleOf(p.component) }}>
    {stackKids(p, 'column')}
  </Stack>
)

// A DataManagementPage lays its header out as the archetype's ids (`data-management-title` + `-toolbar`,
// how Redwood reads it too): drawn as the PAGE header — the title, the toolbar as its actions — not a
// line of text over a row of buttons; the rest of the page as it came.
const dataManagement: Draw = ({ component, m, state, data, ctx }) => {
  const kids = childrenOf(component) as Dict[]
  const title = kids.find((k) => k?.['id'] === 'data-management-title')
  const toolbar = kids.find((k) => k?.['id'] === 'data-management-toolbar')
  if (!title) return vertical({ component, m, state, data, ctx } as NodeProps)
  const rest = kids.filter((k) => k !== title && k !== toolbar)
  const text = interpolate(String(meta(title)['text'] ?? ''), ctx)
  return (
    <Stack direction="vertical" gap="normal">
      <PageHeaderMarkup
        level={0} banner={false} nested={false} crumbs={[]} onCrumb={() => {}} overline="" back={null} visual={null}
        heading="h2" title={text} placeholder="" hasTitleArea={!!text} trailing={null}
        actions={toolbar ? <ComponentRenderer component={toolbar} state={state} data={data} /> : null}
        subtitle="" timestamp="" widgets={null} facts={[]} hasDescription={false}
      />
      <ComponentRenderer component={{ ...component, id: 'data-management-content', children: rest }} state={state} data={data} />
    </Stack>
  )
}

// an overlay found INSIDE a tree (a page's docked detail panel, a Gantt page's task drawer):
// drawn in place as a panel — an overlay the server opens arrives as an Add fragment instead
const inlineOverlay: Draw = ({ component, m, state, data }) => {
  const panel = { ...component, metadata: { ...m, title: m['headerTitle'] ?? m['title'], content: m['content'] } }
  return <Box component={{ ...panel, style: m['width'] ? `width: ${String(m['width'])}; max-width: 100%` : component['style'] }} state={state} data={data} level={2} />
}

// a ComponentAdapter's nested island / a custom field: its content node, under its label
const customField: Draw = ({ m, ctx, state, data }) => {
  if (!node(m['content'])) return null
  return (
    <div>
      {m['label'] ? <Text as="div" size="small" weight="semibold" style={{ marginBottom: 'var(--base-size-4)' }}>{interpolate(String(m['label']), ctx)}</Text> : null}
      <ComponentRenderer component={m['content']} state={state} data={data} />
    </div>
  )
}

const tabLayout: Draw = ({ component, m, state, data }) => <TabLayout component={component} m={m} state={state} data={data} />

const text: Draw = ({ component, m, ctx }) => {
  const value = interpolate(String(m['text'] ?? ''), ctx)
  const level = headingLevel(m['container'] as string | undefined)
  // its own layout style (a section title's `flex: 1` pushes the toolbar to the row's end) and its
  // type (the RAIL wizard's big "2 | 4" counter is a Text the server sizes itself)
  const own = styleOf(component, TEXT_STYLE)
  if (level > 0) {
    return <Heading as={`h${level}` as 'h2'} variant={level <= 2 ? 'medium' : 'small'} style={{ margin: 0, ...own }}>{value}</Heading>
  }
  // variants: b = bold, i = italic
  const variants = (m['variants'] as string[] | undefined) ?? []
  // a `div` Text is HTML (cleaned with the web's one policy), every other container plain text
  if (isHtmlText(m['container'], value)) {
    return (
      <div className="mateu-html-text"
        style={{ fontSize: TEXT_FONT[String(m['size'] ?? '')], margin: m['noMargins'] ? 0 : undefined, fontWeight: variants.includes('b') ? 600 : undefined, fontStyle: variants.includes('i') ? 'italic' : undefined, ...own }}
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(value) }} />
    )
  }
  return (
    <Text as="p" size={TEXT_SIZE[String(m['size'] ?? '')] ?? 'medium'}
      style={{ margin: m['noMargins'] ? 0 : undefined, fontWeight: variants.includes('b') ? 600 : undefined, fontStyle: variants.includes('i') ? 'italic' : undefined, ...own }}>
      {value}
    </Text>
  )
}
const TEXT_STYLE = [...LAYOUT_STYLE, 'margin', 'font-size', 'font-weight', 'letter-spacing', 'line-height', 'text-align']
const TEXT_SIZE: Record<string, 'large' | 'medium' | 'small'> = { xl: 'large', l: 'large', s: 'small', xs: 'small' }
const TEXT_FONT: Record<string, string> = { xl: '1.375rem', l: '1.125rem', s: '.875rem', xs: '.8125rem' }

// `${state.vip ? 'VIP' : ''}`: a badge whose text comes out empty is not shown
const badge: Draw = ({ m, ctx }) => {
  const value = interpolate(String(m['text'] ?? ''), ctx)
  if (!value.trim()) return null
  // iconOnLeft / iconOnRight are wire icon tokens; `pill` rounds it fully (Primer's Label is already the small one)
  const Left = octiconOrGenericOf(m['iconOnLeft'])
  const Right = octiconOrGenericOf(m['iconOnRight'])
  return (
    <Label variant={labelVariantOf(m)} className={m['pill'] === true ? 'mateu-badge-pill' : undefined}>
      {Left && <Left size={12} className="mateu-badge-icon" aria-hidden="true" />}
      {value}
      {Right && <Right size={12} className="mateu-badge-icon" aria-hidden="true" />}
    </Label>
  )
}

const anchor: Draw = ({ m, ctx }) => {
  const url = String(m['url'] ?? '')
  return <Link href={safeHref(url)} target={m['target'] ? String(m['target']) : undefined}>{interpolate(String(m['text'] ?? url), ctx)}</Link>
}

// `valueKey` reads the value off the state (a LongTask's progress); `indeterminate` = busy, no amount
const progressBar: Draw = ({ m, state }) => {
  const text = progressText(m)
  const label = text || String(m['label'] ?? '') || tx('progress')
  if (m['indeterminate'] === true) {
    // one text, seen and announced; without one the spinner has a name of its own
    return (
      <Stack direction="horizontal" gap="normal" align="center" role={text ? 'status' : undefined}>
        <Spinner size="small" srText={text ? null : label} />
        {text ? <Text size="small">{text}</Text> : null}
      </Stack>
    )
  }
  const key = typeof m['valueKey'] === 'string' && m['valueKey'] ? m['valueKey'] : ''
  const value = Number((key ? state[key] : undefined) ?? m['value'] ?? 0) || 0
  const min = Number(m['min'] ?? 0) || 0
  const max = Number(m['max'] ?? 1) || 1
  const progress = max > min ? Math.round(((value - min) / (max - min)) * 100) : 0
  return (
    <div>
      {text ? <Text as="div" size="small" style={{ marginBottom: 'var(--base-size-4)' }}>{text}</Text> : null}
      <ProgressBar progress={Math.min(100, Math.max(0, progress))} bg={progressBg(m['theme'])} aria-label={label}
        // said in words above: a design system that writes the value beside its bar does not say it again
        aria-valuetext={text ? `${progress}%` : undefined} />
    </div>
  )
}

const emptyState: Draw = ({ m, controller }) => (
  <Blankslate>
    {m['title'] ? <Blankslate.Heading>{String(m['title'])}</Blankslate.Heading> : null}
    {m['description'] ? <Blankslate.Description>{String(m['description'])}</Blankslate.Description> : null}
    {m['actionId'] && m['actionLabel'] ? (
      <Blankslate.PrimaryAction onClick={() => void controller.runAction(String(m['actionId']))}>{String(m['actionLabel'])}</Blankslate.PrimaryAction>
    ) : null}
  </Blankslate>
)

const NOTICE_VARIANT: Record<string, 'critical' | 'warning' | 'success' | 'info'> = { danger: 'critical', warning: 'warning', success: 'success' }
const NOTICE_ICON = { critical: StopIcon, warning: AlertIcon, success: CheckCircleIcon, info: InfoIcon } as const
const notice: Draw = ({ component, m, ctx, controller, kids }) => {
  const value = interpolate(String(m['text'] ?? ''), ctx)
  const content = childrenOf(component)
  if (!value.trim() && content.length === 0) return null
  const variant = NOTICE_VARIANT[String(m['theme'] ?? 'info')] ?? 'info'
  const action = m['actionId'] && m['actionLabel']
    ? { id: String(m['actionId']), label: String(m['actionLabel']) }
    : null
  const status = typeof m['status'] === 'string' && m['status'] ? interpolate(m['status'], ctx) : ''
  const icon = typeof m['icon'] === 'string' && m['icon'] ? m['icon'] : ''
  // Primer's Banner always draws its severity icon and stacks content under the title: a Notice that
  // drops the icon, brings its own glyph, carries a status or puts its content on the text's line is
  // drawn as the same tinted strip in Primer's tokens
  const own = m['noIcon'] === true || !!icon || !!status || m['inlineContent'] === true
  if (!own) {
    return (
      <Banner
        title={value || tx('toastInfo')}
        hideTitle={!value}
        description={content.length ? <>{kids()}</> : undefined}
        variant={variant}
        layout={m['slim'] ? 'compact' : 'default'}
        primaryAction={action ? <Banner.PrimaryAction onClick={() => void controller.runAction(action.id)}>{action.label}</Banner.PrimaryAction> : undefined}
      />
    )
  }
  const Glyph = NOTICE_ICON[variant]
  return (
    <div className={`mateu-notice mateu-notice--${variant}${m['slim'] ? ' is-slim' : ''}`} role={variant === 'critical' ? 'alert' : 'status'}
      data-colspan={m['fullWidth'] === true ? 99 : undefined}>
      {m['noIcon'] !== true && (
        icon && !/^[a-z-]+:[a-z0-9-]+$/i.test(icon)
          ? <span className="mateu-notice__glyph" aria-hidden="true">{icon}</span>
          : <span className="mateu-notice__icon" aria-hidden="true"><Glyph size={16} /></span>
      )}
      <div className={'mateu-notice__body' + (m['inlineContent'] === true ? ' is-inline' : '')}>
        {value && <span className="mateu-notice__text">{value}</span>}
        {content.length > 0 && <div className="mateu-notice__content">{kids()}</div>}
      </div>
      {action
        ? <Button size="small" onClick={() => void controller.runAction(action.id)}>{action.label}</Button>
        : status ? <span className="mateu-notice__status">{status}</span> : null}
    </div>
  )
}

const image: Draw = ({ component, m, ctx, controller }) => {
  const raw = interpolate(String(m['src'] ?? ''), ctx).trim()
  // an image whose source is not known yet (a `${state.photo}` still empty) draws nothing, not src=""
  if (!raw) return null
  const src = controller.session.backendUrl(raw)
  return <img src={src} alt={interpolate(String(m['alt'] ?? ''), ctx)} style={{ maxWidth: '100%', ...styleOf(component, IMAGE_STYLE) }} />
}

/** The wire types the core draws itself; the rest are the catalogue's. */
const CORE: Record<string, Draw> = {
  Page: page,
  Form: page,
  Crud: ({ component, m, state, data }) => <CrudRenderer component={component} metadata={m} state={state} data={data} />,
  FormField: ({ m, state }) => <FieldRenderer metadata={m} state={state} />,
  FormLayout: formLayout,
  VerticalLayout: (p) => (p.component['id'] === 'data-management' ? dataManagement(p) : vertical(p)),
  Div: vertical,
  Container: vertical,
  FullWidth: vertical,
  Scroller: vertical,
  Drawer: inlineOverlay,
  Dialog: inlineOverlay,
  MicroFrontend: ({ component, m }) => <MicroFrontend component={component} metadata={m} />,
  Element: ({ m, state, data }) => <Element metadata={m} state={state} data={data} />,
  ResponsiveGrid: ({ component, state, data }) => <ResponsiveGrid component={component} state={state} data={data} />,
  CustomField: customField,
  FormRow: ({ component, kids, state, data }) => (
    <div style={{ display: 'grid', gap: 'var(--stack-gap-normal)', gridTemplateColumns: `repeat(auto-fit, minmax(min(14rem, 100%), 1fr))` }}>
      {childrenOf(component).some(editedInRows)
        // a grid edited in its rows takes the row's whole width (its cells need it), as in the web renderer
        ? childrenOf(component).map((child, i) => (
          <div key={i} style={{ gridColumn: editedInRows(child) ? '1 / -1' : undefined, minWidth: 0 }}>
            <ComponentRenderer component={child} state={state} data={data} />
          </div>
        ))
        : kids()}
    </div>
  ),
  HorizontalLayout: (p) => {
    // a row of buttons only (a dialog's footer): one bar, the ones that do not fit under "More"; without
    // `spacing` they still keep the small gap Vaadin's buttons carry as their margin, never glued together
    const kids = childrenOf(p.component)
    const buttons = kids.length >= 2 && kids.every((k) => meta(k)['type'] === 'Button') ? kids.map(meta) : null
    return (
      <Stack direction="horizontal" wrap={buttons ? 'nowrap' : 'wrap'} gap={buttons && gapOf(p.m) === 'none' ? 'condensed' : gapOf(p.m)} align="center"
        style={{ alignItems: rowAlignOf(p.component, p.m['verticalAlignment']), justifyContent: rowJustification(p.m['justification'] as string | undefined) ?? undefined, ...styleOf(p.component) }}>
        {buttons ? <ButtonRow buttons={buttons} state={p.state} data={p.data} wrap={stampButtonsOf(kids)} /> : stackKids(p, 'row')}
      </Stack>
    )
  },
  FormSection: ({ component, state, data }) => <Box component={component} state={state} data={data} level={2} />,
  Card: ({ component, state, data }) => <Box component={component} state={state} data={data} level={2} />,
  FormSubSection: ({ component, state, data }) => <Box component={component} state={state} data={data} level={3} />,
  TabLayout: tabLayout,
  Tab: ({ kids }) => <>{kids()}</>,
  AccordionLayout: ({ component, state, data }) => <AccordionState panels={childrenOf(component)}><AccordionGroup>{childrenOf(component).map((panel, i) => <AccordionPanel key={i} index={i} panel={panel} state={state} data={data} />)}</AccordionGroup></AccordionState>,
  AccordionPanel: ({ component, state, data }) => <AccordionPanel panel={component} state={state} data={data} />,
  Button: ({ component, m, state, data }) => <ContentButton metadata={m} state={state} data={data} id={String(component['id'] ?? '')} />,
  Text: text,
  Separator: () => <hr style={{ border: 0, borderTop: 'var(--borderWidth-thin) solid var(--borderColor-muted)', margin: 'var(--base-size-8) 0', gridColumn: '1 / -1' }} />,
  Badge: badge,
  Anchor: anchor,
  ProgressBar: progressBar,
  EmptyState: emptyState,
  Notice: notice,
  Skeleton: ({ m }) => <SkeletonText lines={Math.max(1, Number(m['count'] ?? 3) || 3)} />,
  Image: image,
  // `${state.x}` outside code takes the page's values (markdownFill.ts); a reading measure
  Markdown: ({ component, m, ctx }) => <div style={markdownStyle(styleOf(component))}><Markdown source={filledMarkdown(String(m['markdown'] ?? m['text'] ?? ''), ctx as never) ?? ''} /></div>,
  Code: ({ component, m, state, data }) => <CodeView metadata={m} style={styleOf(component)}
    content={(note) => <ComponentRenderer component={note} state={state} data={data} />} />,
  BulletedList: ({ component, m }) => <ul className="mateu-bullets" style={styleOf(component)}>{((m['items'] as unknown[]) ?? []).map((it, i) => <li key={i}>{String(it)}</li>)}</ul>,
  // no type, only children: a root the core composed (a component-tree archetype's page)
  '': ({ component, kids }) => <Stack direction="vertical" gap="normal" style={styleOf(component)}>{kids()}</Stack>,
}

/** The wire types drawn here or in the catalogue (what a conformance count reads). */
// a function, not a constant: the catalogue modules import this one (read after both have loaded)
export const supportedTypes = (): Set<string> => new Set([...Object.keys(CORE).filter(Boolean), ...Object.keys(CATALOGUE)])

/**
 * A ResponsiveGrid as the CSS grid it describes (tracks, named areas, spans), stacked into one
 * column while the grid itself is narrower than its `stackBelow` — measured on the grid, not the
 * window: a grid inside a drawer is narrow on a wide screen.
 */
function ResponsiveGrid({ component, state, data }: { component: Dict; state: Dict; data?: unknown }) {
  const m = meta(component)
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(Infinity)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => setWidth(entries[0]?.contentRect.width ?? Infinity))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const stackBelow = lengthPx(String(m['stackBelow'] ?? ''))
  const stacked = stackBelow > 0 && width < stackBelow
  const areas = String(m['gridTemplateAreas'] ?? '').trim()
  const spans = (m['colSpans'] as number[] | undefined) ?? []
  // a slot listed in stickyAreas stays pinned while the rest of the grid scrolls
  const sticky = new Set(((m['stickyAreas'] as string[] | undefined) ?? []).map(String))
  const kids = childrenOf(component)
  // a dashboard's tiles: a KPI band on its own row, columns that fit, no tile beside an empty rest
  const tiles = areas || spans.length ? undefined : tileGridOf(kids, trackCount(String(m['gridTemplateColumns'] ?? '')), width)
  if (tiles) {
    const declared = tiles.columns === trackCount(String(m['gridTemplateColumns'] ?? ''))
    return (
      <div ref={ref} className="mateu-tile-grid" style={{ gridTemplateColumns: declared ? String(m['gridTemplateColumns']) : `repeat(${tiles.columns}, minmax(0, 1fr))` }}>
        {kids.map((child, i) => (
          <div key={i} style={{ gridColumn: `span ${tiles.tiles[i].span}`, gridRow: tiles.tiles[i].rows > 1 ? `span ${tiles.tiles[i].rows}` : undefined }}>
            <ComponentRenderer component={child} state={state} data={data} />
          </div>
        ))}
      </div>
    )
  }
  return (
    <div
      ref={ref}
      style={{
        display: 'grid',
        gap: String(m['gap'] ?? '') || 'var(--stack-gap-normal)',
        gridTemplateColumns: stacked ? '1fr' : String(m['gridTemplateColumns'] ?? '') || undefined,
        // the wire carries CSS's own quoted rows (`"main aside"`); a slot names its area
        gridTemplateAreas: stacked || !areas ? undefined : areas,
        alignItems: 'start',
      }}
    >
      {kids.map((child, i) => {
        const slot = String((child as Dict)?.['slot'] ?? meta(child)['slot'] ?? '')
        return (
          <div key={i} style={{
            minWidth: 0, gridArea: !stacked && areas && slot ? slot : undefined, gridColumn: !stacked && spans[i] && spans[i] > 1 ? `span ${spans[i]}` : undefined,
            ...(!stacked && areas && sticky.has(slot) ? { position: 'sticky', top: 'var(--base-size-16)', alignSelf: 'start', height: 'fit-content' } : {}),
          }}>
            <ComponentRenderer component={child} state={state} data={data} />
          </div>
        )
      })}
    </div>
  )
}

/** The route keys of the tabs holding the strip being drawn, outermost first (@rn/core/tabRoutes). */
const TabKeyScope = createContext<string[]>([])

/**
 * A TabLayout as Primer's UnderlinePanels: the tab marked `active` (@Tab(open = true)) starts selected,
 * and each tab's `shortcut` (@Tab(shortcut = "alt+1")) selects it from anywhere on the page.
 *
 * Tabs that are URLs (@Tab(key) → `routeKey`): on a page that owns the URL, the strip opens the tab
 * the URL names (its key after the keys of the tabs holding it — /hotels/42/conditions/prices opens
 * Conditions here and Prices in the strip it holds), and selecting a keyed tab pushes its URL (a
 * history entry: back/forward walk the tabs). A rejected save selects the tab holding its first
 * invalid field before focusing it (A3), at every depth, outermost first.
 */
function TabLayout({ component, m, state, data }: { component: Dict; m: Dict; state: Dict; data?: unknown }) {
  const controller = useController()
  const tabs = childrenOf(component)
  const ancestors = useContext(TabKeyScope)
  const routeKeys = tabs.map((t) => (meta(t)['routeKey'] as string | null | undefined) ?? undefined)
  // an island or an overlay does not own the page URL
  const ownsUrl = !controller.windowless && typeof window !== 'undefined'
  const revealed = () => {
    const fieldId = controller.revealRequest?.fieldId
    return fieldId && controller.fieldErrors[fieldId] !== undefined ? tabHoldingField(tabs, fieldId) : -1
  }
  const [selected, setSelected] = useState(() => {
    const reveal = revealed()
    if (reveal >= 0) return `t${reveal}`
    const routed = ownsUrl ? tabPathIndex(window.location.pathname, ancestors, routeKeys) : -1
    return `t${routed >= 0 ? routed : Math.max(0, tabs.findIndex((t) => meta(t)['active'] === true))}`
  })
  // a later refusal while this strip stays mounted: reveal its field too
  const revealSeq = controller.revealRequest?.seq
  const [seenReveal, setSeenReveal] = useState(revealSeq)
  if (revealSeq !== seenReveal) {
    setSeenReveal(revealSeq)
    const reveal = revealed()
    if (reveal >= 0 && `t${reveal}` !== selected) setSelected(`t${reveal}`)
  }
  // the tabs shown so far: a lazy tab's panel (@Tab(load = ON_OPEN)) is drawn once shown, then kept —
  // the others are mounted (hidden) by the design system's panels as before
  const selectedIndex = Number(selected.slice(1))
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set([selectedIndex]))
  if (!shown.has(selectedIndex)) setShown(new Set([...shown, selectedIndex]))
  // the user chose a tab: a keyed one becomes the URL
  const choose = (value: string) => {
    setSelected(value)
    const key = routeKeys[Number(value.slice(1))]
    if (!ownsUrl || !key) return
    const path = tabPathRoute(window.location.pathname, ancestors, routeKeys, key)
    if (path !== window.location.pathname) window.history.pushState(window.history.state, '', path)
  }
  const chooseRef = useRef(choose)
  chooseRef.current = choose
  const shortcuts = tabs.map((t) => String(meta(t)['shortcut'] ?? '')).join('|')
  useEffect(() => {
    const keys = shortcuts.split('|')
    if (!keys.some(Boolean)) return
    const onKey = (e: KeyboardEvent) => {
      const i = keys.findIndex((k) => shortcutMatches(k, e))
      if (i < 0) return
      e.preventDefault()
      chooseRef.current(`t${i}`)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [shortcuts])
  const ctx = { state, data, appState: controller.session.appState }
  // `adaptable` (layout inference): below the web's breakpoint the tabs degrade to an accordion —
  // the same groups, still one open at a time by the user's choice (adaptiveTabsMode.ts)
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const adaptable = m['adaptable'] === true
  useEffect(() => {
    const el = box.current
    if (!adaptable || !el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [adaptable])
  if (adaptable && modeForWidth(width) === 'accordion') {
    const panels = tabs.map((tab, i) => ({ ...(tab as Dict), metadata: { ...meta(tab), active: selected === `t${i}` } }))
    return (
      <div ref={box}>
        <AccordionState panels={panels} onOpen={(i) => choose(`t${i}`)}>
          <AccordionGroup>
            {panels.map((panel, i) => (
              <TabKeyScope.Provider key={i} value={routeKeys[i] ? [...ancestors, routeKeys[i] as string] : ancestors}>
                <AccordionPanel index={i} panel={panel} state={state} data={data} />
              </TabKeyScope.Provider>
            ))}
          </AccordionGroup>
        </AccordionState>
      </div>
    )
  }
  return (
    <div ref={box}>
    <UnderlinePanels aria-label={String(m['label'] ?? tx('tabs'))} value={selected} onChange={({ value }) => choose(value)}>
      {tabs.map((tab, i) => (
        <UnderlinePanels.Tab key={`t${i}`} value={`t${i}`} counter={tabBadgeOf(meta(tab)).text || undefined}>
          {interpolate(String(meta(tab)['label'] ?? ''), ctx)}
        </UnderlinePanels.Tab>
      ))}
      {tabs.map((tab, i) => (
        <UnderlinePanels.Panel key={`p${i}`} value={`t${i}`}>
          <div style={{ paddingTop: 'var(--base-size-16)' }}>
            <TabKeyScope.Provider value={routeKeys[i] ? [...ancestors, routeKeys[i] as string] : ancestors}>
              {tabPanelDrawn(tab, i, selectedIndex, shown, true) && childrenOf(tab).map((c, k) => <ComponentRenderer key={k} component={c} state={state} data={data} />)}
            </TabKeyScope.Provider>
          </div>
        </UnderlinePanels.Panel>
      ))}
    </UnderlinePanels>
      {component['id'] === 'guided-process' && (
        <StepNav index={selectedIndex} count={tabs.length} go={(i) => { choose(`t${i}`); box.current?.scrollIntoView({ block: 'nearest' }) }} />
      )}
    </div>
  )
}

/** A CSS length in px for a width comparison (`40rem` → 640); 0 when it is not one. */
function lengthPx(v: string): number {
  const match = /^(\d+(?:\.\d+)?)(rem|em|px)?$/.exec(v.trim())
  if (!match) return 0
  const n = Number(match[1])
  return match[2] === 'px' ? n : n * 16
}

/**
 * A Button in content: runs its action when somebody claims it (the web's rule), or navigates by
 * `route`. With `children` it is a SPLIT button when it says `split`, else a menu of them
 * (hierarchical actions: sections, submenus, enabledWhen/visibleWhen, confirm — actions/ActionMenus).
 */
function ContentButton({ metadata, state, data }: { metadata: Dict; state: Dict; data?: unknown; id: string }) {
  const controller = useController()
  const ctx = { state, data }
  const onRun = useActionRunner(ctx, (actionId, parameters) => {
    if (controller.claimsButtonAction(actionId)) void controller.runAction(actionId, parameters)
  })
  return <ActionTreeButton button={metadata} ctx={ctx} scope={actionScopeOf(ctx)} onRun={onRun} claimed />
}

/** How many of the form layout's columns a child takes: the whole row, its declared colspan, or one. */
/** The fields of a form layout made only of property cells (directly or in its rows); else null. */
function propertyCellsOf(component: unknown): unknown[] | null {
  const flat = childrenOf(component).flatMap((child) => (meta(child)['type'] === 'FormRow' ? childrenOf(child) : [child]))
  return flat.length > 0 && flat.every((f) => meta(f)['type'] === 'FormField' && meta(f)['propertyCell'] === true) ? flat : null
}

function spanOf(child: unknown, columns: number): string | undefined {
  if (spansAll(child)) return '1 / -1'
  // a row holding a grid edited in its rows: the whole width (its cells need it)
  if (meta(child)['type'] === 'FormRow' && childrenOf(child).some(editedInRows)) return '1 / -1'
  const span = Number(meta(child)['colspan'] ?? 0)
  return span > 1 && columns > 1 ? `span ${Math.min(span, columns)}` : undefined
}

/** A grid field edited in its rows (inlineEditing). */
function editedInRows(child: unknown): boolean {
  const m = meta(child)
  return m['type'] === 'FormField' && m['inlineEditing'] === true && !m['readOnly']
}

/** A child that takes the whole row of a form layout (a separator, a notice marked fullWidth, a grid). */
function spansAll(child: unknown): boolean {
  const m = meta(child)
  const attrs = (m['attributes'] as Dict | undefined) ?? {}
  return m['type'] === 'Separator' || attrs['data-colspan'] != null || m['fullWidth'] === true
    || m['stereotype'] === 'grid' || m['dataType'] === 'array' || m['type'] === 'Crud'
}

/** The few layout properties of a node's own `style` worth keeping in Primer (sizes, gaps). */
/** A server-sent href: http(s), mailto, tel or a relative path — never javascript:. */
function safeHref(url: string): string {
  return /^(https?:|mailto:|tel:|\/|#|[^:]*$)/i.test(url.trim()) ? url : '#'
}
