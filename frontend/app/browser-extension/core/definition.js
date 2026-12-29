// A component of the page as a Mateu definition file: the JSON the server sent, turned back into the YAML that would send
// it. What a definition can hold is what Mateu's schema of them says (schema/specs.json, a copy of
// backend/shared/uidl/specs-schema.json); this file holds only where the two formats differ. Pure.
import { HIDDEN } from './redact.js'
import { yamlOf } from './yaml.js'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const list = (v) => (Array.isArray(v) ? v : [])
const filled = (v) => v !== undefined && v !== null && v !== ''

/** Where the children go, when it is not `content`. */
const CHILDREN = { Div: 'children', DashboardLayout: 'items', Scoreboard: 'metrics', TabLayout: 'tabs', AccordionLayout: 'panels', BoardLayout: 'rows' }
/** Those with a place for each child, in order. */
const PLACES = { SplitLayout: ['master', 'detail'], MasterDetailLayout: ['master', 'detail'] }
/** Absent, these are true: their `false` says something. Any other `false` is the same as nothing. */
const TRUE_BY_DEFAULT = new Set(['spacing', 'searchOnEnter', 'autoFocusOnSearchText', 'open', 'visible', 'navigable', 'canCancel'])
/** Texts that say nothing when they are empty. In others it may count: an image with alt "" is an ornament. */
const EMPTY_IS_NONE = new Set(['description', 'style', 'cssClasses', 'ref', 'id', 'placeholder', 'subtitle'])
/** What is worth nothing in a definition: the server works it out again. */
const DEFAULTS = {
  FormField: { dataType: 'string', stereotype: 'regular', colspan: 1, formColumns: 0, step: 0 },
  Text: { container: 'div' }, Button: { color: 'normal' }, Badge: { color: 'normal' }, CarouselLayout: { duration: 0 }, FormLayout: { maxColumns: 100 },
  GridColumn: { dataType: 'string', stereotype: 'regular' }, HorizontalLayout: { spacing: true }, OnLoadTrigger: { timeoutMillis: 0 }, Action: { timeoutMillis: 0 }, FoldoutLayout: { orientation: 'vertical' }, ConfirmDialog: { openedCondition: 'true' },
  Listing: { listingType: 'table', gridLayout: 'auto', filtersLayout: 'auto', searchOnEnter: true, autoFocusOnSearchText: true, size: 0, initialPage: 0 },
}
/** Kept by the browser or the server for themselves. */
const OWN = new Set(['structureHash', 'observed', 'overlay', 'resolved'])
const OF_A_PAGE = new Set(['level', 'breadcrumbs', 'noBreadcrumbs', 'favicon', 'pageTitle', 'titleIsText',
  'pageWidth', 'pageType', 'selectionListened', 'hasActionOnSelectedRow', 'child', 'canEdit', 'showCards', 'multipleRowSelectionEnabled', 'actions', 'readOnly'])

/** The one every page has. */
const PAGE_STYLE = 'max-width:900px;margin: auto;'

export function definitionOf(root, schema) {
  const defs = schema.$defs
  const notes = new Set()
  const left = new Map() // what has no place in a definition → where it was

  const refOf = (node) => node?.$ref?.split('/').pop()
  const parts = new Set(list(defs.Component?.oneOf).map(refOf))
  const isPart = (type) => parts.has(type)
  const leave = (kind, name) => left.set(`${kind}.${name}`, true)

  /** `value` as the schema's `node` says it is written. undefined: nothing to write. */
  function written(value, node, kind, name) {
    if (value === null || value === undefined) return undefined
    if (typeof value === 'string' && value.includes(HIDDEN)) { notes.add(`${kind}.${name} is not in the file: it holds something hidden for safety.`); return undefined }
    const ref = refOf(node)
    if (ref === 'Component' || defs[ref]?.properties?.type?.const) return component(value, ref === 'Component' ? undefined : ref)
    if (ref === 'Actionable') return menuEntry(value)
    if (ref) node = defs[ref] ?? {}
    if (node.oneOf) {
      const names = node.oneOf.map(refOf)
      if (defs[value?.type] && isPart(value.type)) return component(value)
      const type = names.find((n) => n === value?.type) ?? names.find((n) => n === value?.type + 'Trigger')
      return type ? { type, ...members(value, defs[type], type) } : undefined
    }
    // the names of a definition may be spelled another way: Invoice is vaadin:invoice, bottomEnd is BOTTOM_END
    const bare = (o) => String(o).replace(/^vaadin:/, '').replace(/[^\p{L}\d]/gu, '').toLowerCase()
    if (node.enum) return node.enum.find((o) => o === value) ?? node.enum.find((o) => bare(o) === bare(value)) ?? (leave(kind, name), undefined)
    if (Array.isArray(value)) return node.items ? value.map((v) => (v === null ? null : written(v, node.items, kind, name))).filter((v) => v !== undefined) : safe(value, kind, name)
    if (isObject(value) && node.properties) return members(value, node, kind)
    return safe(value, kind, name)
  }

  /** Free JSON, without what the recording hid. */
  function safe(value, kind, name) {
    if (typeof value === 'string' && value.includes(HIDDEN)) { notes.add(`${kind}.${name} is not in the file: it holds something hidden for safety.`); return undefined }
    if (Array.isArray(value)) return value.map((v) => safe(v, kind, name) ?? null)
    if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, safe(v, kind, name)]).filter(([, v]) => v !== undefined))
    return value
  }

  function members(from, def, kind) {
    const out = {}
    for (const [name, value] of Object.entries(from)) {
      const known = def?.properties?.[name]
      if (value === null || value === undefined || (name === 'type' && (!known || known.const))) continue
      if (!known && (OWN.has(name) || (OF_A_PAGE.has(name) && (kind === 'Form' || kind === 'Listing')))) continue
      if (value === false && !TRUE_BY_DEFAULT.has(name)) continue
      // in a component a list with nothing is the same as none; inside its data it may not be
      if (Array.isArray(value) && !value.length && (!known || def.properties.type?.const)) continue
      if (isObject(value) && !Object.keys(value).length && (refOf(known) || name === 'attributes')) continue
      if (value === '' && EMPTY_IS_NONE.has(name)) continue
      if (DEFAULTS[kind] && DEFAULTS[kind][name] === value) continue
      if (!known) { if (value !== 0 && value !== '') leave(kind, name); continue }
      const text = written(value, known, kind, name)
      if (text !== undefined) out[name] = text
    }
    return out
  }

  function button(from) {
    const { children, split, route, ...own } = from
    const out = { ...own }
    if (filled(route)) out.actionable = { type: 'RouteLink', route }
    if (!children?.length) return { type: 'Button', ...members(out, defs.Button, 'Button'), ...(out.actionable && { actionable: out.actionable }) }
    const group = { type: 'ButtonGroup' }
    if (split) group.primary = button({ ...from, children: undefined, split: undefined })
    else Object.assign(group, members(own, defs.ButtonGroup, 'ButtonGroup'))
    group.buttons = children.map(button)
    return group
  }

  /** An option of a menu, or its like. */
  function menuEntry(from) {
    if (from.separator) return { type: 'MenuSeparator' }
    const type = from.submenus?.length || (from.submenus && !filled(from.route) && !filled(from.actionId)) ? 'Menu' : filled(from.actionId) ? 'MethodLink' : 'RouteLink'
    const own = { ...from }
    if (type === 'Menu') { delete own.submenus; delete own.route; delete own.actionId }
    if (type === 'MethodLink') { own.methodName = own.actionId; delete own.actionId; delete own.route }
    for (const name of ['visible', 'explode', 'shellLabel', 'type', 'submenus', 'separator']) delete own[name]
    const out = { type, ...members(own, defs[type], type) }
    if (type === 'Menu') out.submenu = from.submenus.map(menuEntry)
    return out
  }

  /** The header of a page or a form: a definition has shorter names for its parts. */
  function header(meta) {
    const out = { ...meta }
    if (meta.badges) out.badges = meta.badges.map((b) => ({ label: b.text, color: b.color === 'normal' ? undefined : b.color }))
    if (list(meta.badges).some((b) => b.pill || b.small || b.primary)) leave('Form', 'badges.pill')
    if (meta.kpis) out.kpis = meta.kpis.map((k) => ({ ...k, type: undefined, label: k.title ?? k.label, value: k.text ?? k.value, title: undefined, text: undefined }))
    if (meta.switcher?.type === 'context') leave('Form', 'recordSwitcher.type')
    if (meta.switcher) { out.recordSwitcher = { ...meta.switcher, type: undefined }; delete out.switcher }
    if (meta.banners) out.banners = meta.banners.map((b) => ({ theme: b.theme, title: b.title, description: b.description, closeable: b.hasCloseButton, timeoutSeconds: b.timeoutSeconds || undefined }))
    if (meta.fabs) out.fabs = meta.fabs.map((f) => ({ ...f, id: undefined }))
    if (meta.avatar?.style) out.avatar = { ...meta.avatar, style: meta.avatar.style.replace(/;?width: 4rem;height: 4rem;$/, '') || undefined }
    if (meta.template) { delete out.template; notes.add('The page template is in the file as the layout it gave, not by its name.') }
    if (meta.pageTitle && !meta.title) out.title = meta.pageTitle
    return out
  }

  const SHAPES = {
    Page: (m) => ['Form', header(m)],
    Form: (m) => ['Form', header(m)],
    Crud: ({ crudlType, ...m }) => ['Listing', { ...m, listingType: crudlType, filters: m.filters?.map((f) => ({ type: 'FormField', ...f })) }],
    FormField: ({ fieldId, attributes, ...m }) => ['FormField', { id: fieldId, ...m, ...(m.stereotype !== 'slider' && { sliderMin: m.sliderMin || undefined, sliderMax: m.sliderMax === 100 ? undefined : m.sliderMax || undefined }), optionsColumns: m.optionsColumns > 1 ? m.optionsColumns : undefined, attributes: Array.isArray(attributes) ? Object.fromEntries(attributes.map((a) => [a.key, a.value])) : attributes }],
    VirtualList: (m) => ['VirtualList', { ...m, page: m.page && { ...m.page, content: list(m.page.content).map((c) => component(c)) } }],
    Icon: (m) => ['Icon', { ...m, icon: m.icon === '' ? 'None' : m.icon }],
    GridColumn: ({ autoWidth, ...m }) => ['GridColumn', { ...m, autoWidth: filled(m.width) && autoWidth ? true : undefined }],
    Dialog: ({ boundStatePath, ...m }) => ['Dialog', { ...m, bind: boundStatePath }],
    Drawer: ({ boundStatePath, ...m }) => ['Drawer', { ...m, bind: boundStatePath }],
  }

  /** The one component that holds `many`. */
  const together = (many) => (many.length > 1 ? { type: 'Div', children: many } : many[0])

  function component(json, asked) {
    if (!isObject(json)) return undefined
    if (json.type === 'ServerSide') return view(json)
    const placed = json.type === 'ClientSide' || (!json.type && isObject(json.metadata))
    // in some places a component travels as its metadata alone
    const meta = placed ? json.metadata ?? {} : json
    let kind = meta.type ?? asked
    if (kind === 'Button') return button({ ...meta, ...(filled(json.id) && placed && { id: json.id }), ...envelope(json, placed) })
    if (kind === 'App') { notes.add('The shell of the app (its menu and header) is not in the file.'); return together(list(json.children).map((c) => component(c)).filter(Boolean)) }
    let own = meta
    if (SHAPES[kind]) [kind, own] = SHAPES[kind](meta)
    const def = defs[kind]
    if (!def) { notes.add(`${kind} cannot be written in a definition: it is not in the file.`); return undefined }
    const out = { type: kind }
    if (placed && filled(json.id) && !isMade(json.id) && def.properties.id && !own.id) out.id = json.id
    Object.assign(out, members(own, def, kind))
    if (kind === 'ResponsiveGrid' && own.gridTemplateColumns) { left.delete('ResponsiveGrid.gridTemplateColumns'); tracks(own.gridTemplateColumns, out) }
    if (!placed) return out
    const around = envelope(json, true)
    if (kind === 'VerticalLayout' && /overflow: hidden;$/.test(around.style ?? '')) { out.hiddenOverflow = true; around.style = around.style.replace(/\s*;?\s*overflow: hidden;$/, '') || undefined }
    for (const [name, value] of Object.entries(around)) {
      if (!filled(value)) continue
      if (def.properties[name]) out[name] = name === 'load' ? written(value, def.properties.load, kind, 'load') : value
      else leave(kind, name)
    }
    const children = list(json.children)
    if (kind === 'FoldoutLayout') foldout(out, children, own)
    else if (PLACES[kind]) PLACES[kind].forEach((place, i) => { const c = children[i] && component(children[i]); if (c) out[place] = c })
    else if (children.length) {
      const place = CHILDREN[kind] ?? 'content'
      // the growth of a child is said by its parent: written twice it would be applied twice
      const drawn = children.map((c, i) => component(own.flexGrows?.[i] === undefined ? c : { ...c, style: c.style?.replace(`flex-grow: ${own.flexGrows[i]};`, '') || undefined }))
        // a grid with named areas: each child says which is its own
        .map((c, i) => (c && kind === 'ResponsiveGrid' && own.gridTemplateAreas && filled(children[i].slot) ? { type: 'Slotted', slot: children[i].slot, content: c } : c)).filter(Boolean)
      if (def.properties[place]?.type === 'array') out[place] = drawn
      else if (refOf(def.properties[place]) === 'Component') out[place] = together(drawn)
      else leave(kind, 'children')
    }
    return out
  }

  const envelope = (json, placed) => (placed ? { style: json.style || undefined, cssClasses: json.cssClasses || undefined, load: json.load } : {})

  /** An id the server makes up each time. */
  const isMade = (id) => /^([a-z]+-)?[0-9a-f]{8}((-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/i.test(id)

  function tracks(columns, out) {
    const sizes = columns.trim().split(/\s+(?![^(]*\))/)
    const track = (s) => (s === 'auto' ? { size: 'hug' } : s === '1fr' ? { size: 'fill' } : { size: 'fixed', length: s })
    out.columns = sizes.map(track)
  }

  function foldout(out, children, own) {
    const at = (slot) => { const c = children.find((x) => x.slot === slot); return c && component(c) }
    const overview = at('overview')
    if (overview) out.overview = overview
    out.panels = list(own.panels).map((p, i) => {
      const panel = { type: 'FoldoutPanel', ...members(p, defs.FoldoutPanel, 'FoldoutPanel') }
      const content = at(`panel-${i}`), summary = at(`summary-${i}`)
      if (summary) panel.summary = summary
      if (content) panel.content = content
      return panel
    })
    if (own.badges?.length) out.badges = own.badges.map((text) => ({ type: 'Badge', text }))
  }

  /** A view inside a view: what it draws, without the class that answers for it. */
  function view(json) {
    if (json !== root && filled(json.serverSideType)) notes.add(`${json.serverSideType.split('.').pop()} is in the file as what it draws now. Its class is not.`)
    const drawn = list(json.children).map((c) => component(c)).filter(Boolean)
    if (json !== root && list(json.actions).some(isWritable)) notes.add('The actions of the views inside are not in the file: export those views on their own.')
    const { style, cssClasses } = json === root ? {} : json
    if (json === root && filled(style) && style !== PAGE_STYLE) leave('View', 'style')
    return drawn.length && (filled(style) || filled(cssClasses)) ? { type: 'Div', children: drawn, ...(style && { style }), ...(cssClasses && { cssClasses }) } : together(drawn)
  }

  const isWritable = (a) => a.href || a.js || a.customEvent || a.restAction || list(a.commands).length > 0
  const STEPS = {
    NavigateTo: (d) => ({ type: 'Navigate', route: d }), RunAction: (d) => ({ type: 'RunAction', actionId: d?.actionId, parameters: d?.parameters }),
    DispatchEvent: (d) => ({ type: 'Emit', event: d?.eventName, payload: d?.payload }), CloseModal: (d) => ({ type: 'CloseOverlay', event: d?.eventName, payload: d?.payload }),
    MarkAsClean: () => ({ type: 'MarkClean' }), MarkAsDirty: () => ({ type: 'MarkDirty' }),
  }
  const trimmed = (v) => (Array.isArray(v) ? v.map(trimmed) : isObject(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== null).map(([k, x]) => [k, trimmed(x)])) : v)
  const steps = (commands) => commands.flatMap((c) => (c.type === 'Flow' ? c.data?.steps ?? [] : STEPS[c.type] ? [STEPS[c.type](c.data)] : c.data?.type ? [c.data] : (notes.add(`The step ${c.type} is not in the file: a definition has none like it.`), [])))

  function action(from) {
    const out = members(from, defs.Action, 'Action')
    delete out.commands
    left.delete('Action.commands')
    if (list(from.commands).length) out.steps = trimmed(steps(from.commands))
    return out
  }

  const drawn = component(root)
  if (JSON.stringify(drawn)?.includes('"type":"Slotted"')) notes.add('It has a grid with named areas (Slotted): only the Java server reads those from a file.')
  if (!drawn) return { notes: [...notes, 'There is nothing here that a definition can hold.'] }
  let file = drawn
  if (root.type !== 'ServerSide' && /"actionId":"[^"_]/.test(JSON.stringify(drawn))) notes.add('Its buttons run actions of the view it is in. To have those, export the view.')
  if (root.type === 'ServerSide') {
    // __restfetch__ and its like are the server's own
    const all = list(root.actions).filter((a) => a.id && !a.id.startsWith('_'))
    const actions = all.filter(isWritable).map(action)
    const ids = all.filter((a) => !isWritable(a)).map((a) => a.id)
    const triggers = list(root.triggers).map((t) => written(t, { $ref: '#/$defs/Trigger' }, 'Trigger', '')).filter(Boolean)
    if (ids.length) notes.add(`${ids.length === 1 ? 'One action runs' : `${ids.length} actions run`} on the server and ${ids.length === 1 ? 'has' : 'have'} to be written in a class: ${ids.slice(0, 8).join(', ')}${ids.length > 8 ? '…' : ''}.`)
    if (list(root.rules).length) notes.add('Its rules are not in the file: a definition has no place for them.')
    const own = list(root.validations).filter((v) => v.message !== 'Cannot be empty')
    if (own.length) notes.add('Its own validations are not in the file, only which fields are required.')
    if (root.confirmOnNavigationIfDirty && drawn.type === 'Form') drawn.confirmOnNavigationIfDirty = true
    const inferred = drawn.type === 'Listing' ? 'collection' : 'form'
    const pageType = root.pageType && root.pageType !== inferred && root.pageType !== 'form' ? root.pageType : undefined
    if (root.pageWidth) leave('View', 'pageWidth')
    if (actions.length || triggers.length || pageType) file = { ...(pageType && { pageType }), layout: drawn, ...(actions.length && { actions }), ...(triggers.length && { triggers }) }
  }
  if (/"(id|bind)":|\$\{/.test(JSON.stringify(drawn))) notes.add('The values of the fields are not in the file: the route gives them, in its `state` or its `data`.')
  if (left.size) notes.add(`Without a place in a definition: ${[...left.keys()].join(', ')}.`)
  return { file, notes: [...notes], text: yamlOf(file) }
}
