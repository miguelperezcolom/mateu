// Figma → specs/ui YAML. Reads a Figma file as the REST API returns it (`GET /v1/files/:key`) and
// writes one YAML page per screen, mapping every `Mateu/*` instance BACK through
// design/figma/contract.json — the same contract the plugin builds the library from. The rules
// (what a slot is, how a `#config` line reads, what a plain frame becomes) are the contract's
// `yamlConventions`; each entry's `yaml` says what it becomes.
//
// The converter never invents a name: every target path is resolved against the generated
// authoring schema (uidl-schema.json) and a value is typed by it; what the schema does not
// describe is dropped with a warning.

import { Schema } from './schema.mjs'
import { toYaml } from './yaml.mjs'

export const SCHEMA_URL =
  'https://raw.githubusercontent.com/miguelperezcolom/mateu/master/backend/shared/uidl/specs-schema.json'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
/** The page the plugin's self-test command draws in the library file. */
export const SELF_TEST_PAGE = 'Mateu · Self-test'
const SLOT = /^slot:(.+)$/
const PARTIAL = /^partial:(.+)$/
/** Layer types that only draw: never content, never a warning. */
const DECORATION = new Set([
  'RECTANGLE', 'ELLIPSE', 'LINE', 'VECTOR', 'STAR', 'POLYGON', 'REGULAR_POLYGON', 'BOOLEAN_OPERATION',
])
const CONTAINER_KEY ={ VerticalLayout: 'content', HorizontalLayout: 'content', FormLayout: 'content' }

/**
 * A frame name as a file path / route: lower case, Latin accents dropped, every run of what is not a
 * letter, a combining mark or a digit (in ANY script: a Japanese, Cyrillic, Thai or Devanagari name
 * keeps its meaning — the marks of `สวัสดี` / `हिन्दी` are part of the word) turned into `-`; a
 * segment longer than {@link MAX_SEGMENT} code points is cut.
 * A `/` nests a folder; empty segments (`/x/`, `a//b`, `..`) are dropped, so a path never starts or
 * ends with `/` and never climbs out of the output folder.
 */
export function slugify(name) {
  return slugOf(name, true)
}

function slugOf(name, capped) {
  const segments = String(name)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .split('/')
    .map((s) => trimDashes(s.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')))
    .map((s) => (capped ? trimDashes(capSegment(s)) : s))
    .filter(Boolean)
  return segments.join('/') || 'page'
}

/**
 * The longest a path segment of a slug gets, in code points: even 60 four-byte characters are 240
 * bytes of UTF-8, under the 255-byte file-name limit of every file system once `.yaml` is added (a
 * longer frame name crashed the CLI with ENAMETOOLONG after it had written the earlier files).
 */
export const MAX_SEGMENT = 60

function capSegment(segment) {
  const points = Array.from(segment)
  return points.length <= MAX_SEGMENT ? segment : points.slice(0, MAX_SEGMENT).join('')
}

/** True when a name's slug had a segment cut to {@link MAX_SEGMENT}. */
export function slugWasCapped(name) {
  return slugOf(name, true) !== slugOf(name, false)
}

/**
 * The file names and folders of specs/ui that are not pages (DevSpecs/SpecWriter read them by name):
 * a screen whose name slugifies to one of them is renamed, never written over the authored file.
 */
export const AUTHORED_FILES = new Set(['routes', 'sources', 'project', 'actions', 'types', 'components'])
export const AUTHORED_FOLDERS = new Set(['translations', 'environments', 'partials'])

/** The first line of every file the converter writes: what tells it from a hand-written one. */
export const GENERATED_HEADER = '# Generated from the Figma frame '

/** True when [text] was written by this converter (so it may be written over or cleaned). */
export const wasGenerated = (text) => String(text ?? '').replace(/^\uFEFF/, '').startsWith(GENERATED_HEADER)

/** A one-line, comment-safe form of a name for the generated header. */
const oneLine = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')

/** Every action id a converted value names: `actionId` and the `*ActionId` keys, at any depth. */
export function actionIdsOf(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => actionIdsOf(v, out))
  else if (isObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (/^(actionId|.+ActionId)$/.test(k) && typeof v === 'string') out.add(v)
      else actionIdsOf(v, out)
    }
  }
  return out
}

/**
 * A design can only NAME an action: what it does lives in the action catalogue (or a page's
 * `actions:`, or a view model). A definition-only page advertises nothing else, so a button naming
 * an undeclared id is dropped by the client without a word — this says so at conversion time.
 * `declared` = the ids the specs/ui folder declares.
 */
export function undeclaredActionWarnings(files, declared) {
  const warnings = []
  for (const f of files) {
    for (const id of actionIdsOf(f.value)) {
      if (declared.has(id)) continue
      warnings.push(
        `${f.path}: action "${id}" is not declared in this specs/ui: declare it in actions.yaml (or bind a view model that handles it), or the button does nothing`,
      )
    }
  }
  return warnings
}

/**
 * The `data` property of a Chart (contract `yamlConventions.chartData`): `Label=number` items split
 * by `;` when the text has one, else by `,`, optionally after `Series name:`. Returns
 * `{chartData: {labels, datasets: [{label?, data}]} | undefined, problems: [message]}`.
 */
export function parseChartData(text) {
  const problems = []
  let source = String(text ?? '').trim()
  let series
  const colon = source.indexOf(':')
  if (colon >= 0 && (source.indexOf('=') < 0 || colon < source.indexOf('='))) {
    series = source.substring(0, colon).trim() || undefined
    source = source.substring(colon + 1)
  }
  const labels = []
  const data = []
  for (const raw of source.split(source.includes(';') ? ';' : ',')) {
    const item = raw.trim()
    if (item === '') continue
    const eq = item.lastIndexOf('=')
    const label = eq >= 0 ? item.substring(0, eq).trim() : ''
    const number = eq >= 0 ? Number(item.substring(eq + 1).trim().replace(',', '.')) : NaN
    if (label === '' || item.substring(eq + 1).trim() === '' || !Number.isFinite(number)) {
      problems.push(`"${item}" needs a label and a number (Label=12)`)
      continue
    }
    labels.push(label)
    data.push(number)
  }
  if (!labels.length) {
    if (source.trim()) problems.push(`"${String(text).trim()}" lists no value`)
    return { chartData: undefined, problems }
  }
  return { chartData: { labels, datasets: [{ ...(series ? { label: series } : {}), data }] }, problems }
}

/**
 * The `options` property of a Select / RadioGroup (contract `yamlConventions.options`): items split
 * by `;` when the text has one, else by `,`; each a bare label (value = the label slugified) or
 * `value=Label`. Returns `{options: [{value, label}], problems: [message]}` — a malformed item is a
 * problem and is left out, an empty one is skipped.
 */
export function parseOptions(text) {
  const options = []
  const problems = []
  const seen = new Set()
  const source = String(text ?? '')
  for (const raw of source.split(source.includes(';') ? ';' : ',')) {
    const item = raw.trim()
    if (item === '') continue
    let value, label
    const eq = item.indexOf('=')
    if (eq >= 0) {
      value = item.substring(0, eq).trim()
      label = item.substring(eq + 1).trim()
      if (value === '' || label === '') {
        problems.push(`"${item}" needs a value and a label (value=Label)`)
        continue
      }
    } else {
      label = item
      value = label
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
      if (value === '') {
        problems.push(`"${item}" makes no value: write it as value=Label`)
        continue
      }
    }
    if (seen.has(value)) {
      problems.push(`the value "${value}" is given twice ("${item}" left out)`)
      continue
    }
    seen.add(value)
    options.push({ value, label })
  }
  if (options.length === 0 && problems.length === 0) problems.push(`"${source}" lists no option`)
  return { options, problems }
}

/** The items of a data property: split by `;` when the text has a `;` or a field bar, else by `,`. */
function splitItems(text) {
  const source = String(text ?? '')
  return source.split(/[;|]/.test(source) ? ';' : ',').map((s) => s.trim()).filter(Boolean)
}

const splitList = (text) => text.split(',').map((s) => s.trim()).filter(Boolean)

/** One item's `a | b | c` as an object with those `fields`, typed by `types`; null = a problem. */
function record(item, fields, types, problems) {
  const parts = item.split('|').map((s) => s.trim())
  if (parts.length > fields.length || !parts[0]) {
    problems.push(`"${item}" is not ${fields.join(' | ')}`)
    return null
  }
  const out = {}
  fields.forEach((field, i) => {
    const text = parts[i]
    if (!text) return
    const type = types[field]
    if (type === 'array') out[field] = splitList(text)
    else if (type === 'boolean') { if (text === 'true') out[field] = true } // false is every boolean's default
    else if (type !== 'number' && type !== 'integer') out[field] = text
    else if (Number.isFinite(Number(text))) out[field] = Number(text)
    else problems.push(`"${text}" is not a number (${field} of "${parts[0]}")`)
  })
  return out
}

/** `a | b; c | d` (contract `yamlConventions.data`): `{records, problems}`. */
export function parseRecords(text, fields, types = {}) {
  const problems = []
  const records = splitItems(text).map((item) => record(item, fields, types, problems)).filter(Boolean)
  return { records, problems }
}

/** `Head: item, item; Head: item`: `{groups: [{head, items}], problems}`. */
export function parseGroups(text, fields, types = {}) {
  const problems = []
  const groups = []
  for (const raw of String(text ?? '').split(';').map((s) => s.trim()).filter(Boolean)) {
    const colon = raw.indexOf(':')
    const head = (colon < 0 ? raw : raw.substring(0, colon)).trim()
    if (!head) {
      problems.push(`"${raw}" needs a name before the colon`)
      continue
    }
    const items = splitList(colon < 0 ? '' : raw.substring(colon + 1))
    groups.push({ head, items: items.map((item) => record(item, fields, types, problems)).filter(Boolean) })
  }
  return { groups, problems }
}

/** Groups read as a hierarchy: the first head is the root, a later head is somebody already in it. */
export function parseTree(text, fields) {
  const { groups, problems } = parseGroups(text, fields)
  const known = new Map()
  let root
  for (const { head, items } of groups) {
    let parent = known.get(head)
    if (!parent) {
      if (root) {
        problems.push(`"${head}" is nobody's child: name it as a child first`)
        continue
      }
      parent = root = { title: head }
      known.set(head, root)
    }
    for (const child of items) {
      if (known.has(child.title)) {
        problems.push(`"${child.title}" is there twice`)
        continue
      }
      known.set(child.title, child)
      parent.children = [...(parent.children ?? []), child]
    }
  }
  return { root, problems }
}

/** A top-level layer that can be a screen (hidden ones and `_` scratch frames never are). */
export function isScreen(node) {
  if (node.visible === false || String(node.name ?? '').startsWith('_')) return false
  return ['FRAME', 'INSTANCE', 'SECTION', 'GROUP'].includes(node.type)
}

/**
 * The pages of the kit itself, which hold no screens: the library's `Mateu ·` pages and, in a file
 * that has them (somebody designs in their copy of the UI Kit), the kit's own `Cover`.
 */
export function kitPages(file) {
  const canvases = (file.document?.children ?? []).filter((c) => c.type === 'CANVAS')
  const library = canvases.filter((c) => /^Mateu ·/.test(c.name))
  return new Set(library.length ? [...library, ...canvases.filter((c) => c.name === 'Cover')] : [])
}

/**
 * The screens of a file, in document order: the top-level layers of every design page (the
 * kit's own pages skipped). A Figma SECTION only organises the canvas, so its own
 * screens are the screens (sections nest), never one page stacking them all.
 */
export function screensOf(file) {
  const out = []
  const visit = (node) => {
    if (!isScreen(node)) return
    if (node.type === 'SECTION') (node.children ?? []).forEach(visit)
    else out.push(node)
  }
  const kit = kitPages(file)
  for (const canvas of file.document?.children ?? []) {
    if (canvas.type !== 'CANVAS' || kit.has(canvas)) continue
    for (const node of canvas.children ?? []) visit(node)
  }
  return out
}

/** The contract, indexed for reading instances back. */
export class Contract {
  constructor(json) {
    this.json = json
    this.byName = new Map(json.components.map((e) => [e.name, e]))
    this.conventions = json.yamlConventions ?? {}
  }

  entry(name) {
    return this.byName.get(name)
  }

  /** All the params an entry can be read with (variants, `#config` props, text layers). */
  static params(entry) {
    return new Set([
      ...Object.keys(entry.variants ?? {}),
      ...Object.keys(entry.props ?? {}),
      ...Object.values(entry.texts ?? {}),
    ])
  }

  /**
   * What a TEXT/BOOLEAN component property of the entry carries — `{param, layer?, index}` — or
   * null. The plugin (design/figma/plugin/src/plan.ts) names a `props` key as the param, and a
   * `texts` layer as its param when unambiguous, else as the layer itself (`Title1`); this reads
   * every one of those spellings back.
   */
  static property(entry, name) {
    const texts = entry.texts ?? {}
    const index = (layer) => Number((layer.match(/(\d+)$/) ?? [])[1] ?? 1)
    if (name in texts) return { param: texts[name], layer: name, index: index(name) }
    if (entry.props && name in entry.props) return { param: name, index: 1 }
    const layers = Object.keys(texts).filter((l) => texts[l] === name)
    if (layers.length === 1) return { param: name, layer: layers[0], index: index(layers[0]) }
    return null
  }

  /**
   * The texts an untouched layer still shows: its own name, and the text the sketch draws in a
   * primitive that names its layer apart from its text (`{text: "+", layer: "Icon"}`).
   */
  static placeholders(entry, layer) {
    const out = new Set([layer])
    const walk = (n) => {
      if (Array.isArray(n)) return n.forEach(walk)
      if (!isObject(n)) return
      if (n.layer === layer && typeof n.text === 'string') out.add(n.text)
      Object.values(n).forEach(walk)
    }
    walk(entry.sketch)
    return out
  }
}

/** The slots made of one kind of piece, and that piece (a record of the schema, not a component). */
const PART_SLOTS = {
  'template.steps': 'GuidedProcessStep',
  'template.end': 'DockedPanel',
  'template.bottom': 'DockedPanel',
}

/** Components that draw their action only when it has both a label and an id. */
const ACTION_NEEDS_ID = new Set(['Notice', 'EmptyState', 'TaskProgress'])

export class FigmaToYaml {
  /**
   * `drawnValues`: keep what a field draws as its value (`f.drawn`, field id → text), for a UI
   * published with no backend, where what the design shows IS the data. Off, a drawn value is an
   * illustration and stays out of the output.
   */
  constructor({ contract, schema, drawnValues = false }) {
    /** The pieces converted, by the object they became. */
    this.parts = new WeakMap()
    this.contract = contract instanceof Contract ? contract : new Contract(contract)
    this.schema = schema instanceof Schema ? schema : new Schema(schema)
    this.drawnValues = drawnValues
  }

  /**
   * Converts a whole Figma file. Returns `{files: [{path, frame, text, value}], warnings}`, the
   * files in document order, partials last.
   */
  convert(file) {
    this.selfTesting = false
    this.file = file
    this.warnings = []
    this.partials = new Map()
    this.partialSlugs = new Map()
    const files = []
    const taken = new Set()
    for (const node of screensOf(file)) {
      const value = this.screen(node)
      if (!value) continue
      const base = this.pagePath(node)
      let path = `${base}.yaml`
      for (let i = 2; taken.has(path); i++) path = `${base}-${i}.yaml`
      taken.add(path)
      files.push({ path, frame: node.name, nodeId: node.id, value, ...(Object.keys(this.drawn).length ? { drawn: this.drawn } : {}) })
    }
    for (const [slug, p] of this.partials) {
      files.push({ path: `partials/${slug}.yaml`, frame: p.frame, nodeId: p.nodeId, value: p.value, partial: true })
    }
    for (const f of files) f.text = this.render(f)
    return { files, warnings: this.warnings }
  }

  /**
   * Converts the `Mateu · Self-test` page the plugin's "Mateu Library Self-test" command draws in
   * the LIBRARY file (a page every ordinary conversion skips): every instance on it, one by one.
   * Returns `{page, results: [{name, cell, nodeId, status, value, warnings}]}` — status `ok` (a
   * component, no warnings), `failed` (warnings), or `noYaml` (an entry the contract maps to no YAML,
   * a Java archetype). `page` is null when the file has no self-test page.
   */
  selfTest(file, pageName = SELF_TEST_PAGE) {
    this.file = file
    this.selfTesting = true
    this.partials = new Map()
    this.partialSlugs = new Map()
    const canvas = (file.document?.children ?? []).find((c) => c.type === 'CANVAS' && c.name === pageName)
    if (!canvas) return { page: null, results: [] }
    const results = []
    const visit = (node, cell) => {
      if (node.visible === false || node.name.startsWith('_') || node.name.startsWith('#')) return
      if (node.type === 'INSTANCE') {
        const entry = this.entryOf(node)
        this.warnings = []
        this.into = []
        const name = entry?.name ?? this.componentName(node) ?? node.componentId
        if (entry && !entry.yaml) {
          results.push({ name, cell, nodeId: node.id, status: 'noYaml', value: null, warnings: [] })
          return
        }
        const out = this.node(node)
        const value = isObject(out) && out.into ? out.value : out
        const warnings = this.warnings
        const ok = !!entry && isObject(value) && warnings.length === 0
        results.push({ name, cell, nodeId: node.id, status: ok ? 'ok' : 'failed', value: value ?? null, warnings: entry ? warnings : [`not a Mateu component`, ...warnings] })
        return
      }
      for (const child of node.children ?? []) visit(child, node.name.startsWith('cell ') ? node.name.substring(5) : cell)
    }
    for (const node of canvas.children ?? []) visit(node, null)
    this.warnings = []
    return { page: canvas.name, results }
  }

  /**
   * Keys in the order people read a component in: `type` and `id` first, then the scalars as
   * the mapping wrote them, then what the component holds (objects and lists).
   */
  tidy(value) {
    if (Array.isArray(value)) return value.map((v) => this.tidy(v))
    if (!isObject(value)) return value
    const keys = Object.keys(value)
    const head = ['$schema', 'type', 'id'].filter((k) => k in value)
    const scalars = keys.filter((k) => !head.includes(k) && !isObject(value[k]) && !Array.isArray(value[k]))
    const nested = keys.filter((k) => !head.includes(k) && !scalars.includes(k))
    const out = {}
    for (const k of [...head, ...scalars, ...nested]) out[k] = this.tidy(value[k])
    return out
  }

  render(f) {
    const head = [
      `${GENERATED_HEADER}"${oneLine(f.frame)}" (node ${oneLine(f.nodeId)}) by design/figma/to-yaml.`,
      '# Regenerate it from the design rather than editing it by hand.',
    ]
    const value = f.partial || !f.value.type ? f.value : { $schema: SCHEMA_URL, ...f.value }
    return head.join('\n') + '\n' + toYaml(f.partial || !f.value.type ? this.tidy(value) : this.page(value))
  }

  /** A warning about how a component is used. The library self-test fills every slot and text with samples, so it skips these. */
  advise(node, message) {
    if (!this.selfTesting) this.warn(node, message)
  }

  warn(node, message) {
    this.warnings.push(`${node?.name ?? '?'} (${node?.id ?? '?'}): ${message}`)
  }

  isScreen(node) {
    return isScreen(node)
  }

  /**
   * The file a screen is written to, without `.yaml`: its name slugified, renamed (`routes-page`)
   * when it would land on a file or folder of specs/ui that is not a page.
   */
  pagePath(node) {
    const slug = slugify(node.name)
    if (slugWasCapped(node.name)) this.warn(node, `the frame name is too long for a file name: written as "${slug}.yaml" (rename the frame to choose another name)`)
    const [first, ...rest] = slug.split('/')
    const authored = rest.length === 0 ? AUTHORED_FILES.has(first) : AUTHORED_FOLDERS.has(first)
    if (!authored) return slug
    const renamed = [`${first}-page`, ...rest].join('/')
    this.warn(node, `"${slug}.yaml" is a specs/ui file that is not a page: written as "${renamed}.yaml" (rename the frame to choose another name)`)
    return renamed
  }

  // ── instances ────────────────────────────────────────────────────────────────────────────

  /** The contract name of an instance: its component set's name, else its component's. */
  componentName(node) {
    const comp = this.file.components?.[node.componentId]
    if (!comp) return null
    if (comp.componentSetId) {
      const set = this.file.componentSets?.[comp.componentSetId]
      if (set) return set.name
    }
    return comp.name
  }

  entryOf(node) {
    if (node.type !== 'INSTANCE') return null
    const name = this.componentName(node)
    return name ? this.contract.entry(name) ?? null : null
  }

  isTemplate(node) {
    const e = this.entryOf(node)
    return !!e && e.kind === 'pageTemplate'
  }

  /** The instance's variant values: its componentProperties, else its variant's name. */
  variantsOf(node) {
    const out = {}
    for (const [k, v] of Object.entries(node.componentProperties ?? {})) {
      if (v && v.type === 'VARIANT') out[k.replace(/#.*$/, '')] = String(v.value)
    }
    if (Object.keys(out).length === 0) {
      const comp = this.file.components?.[node.componentId]
      for (const part of (comp?.name ?? '').split(',')) {
        const m = part.match(/^\s*([^=]+)=(.*)$/)
        if (m) out[m[1].trim()] = m[2].trim()
      }
    }
    return out
  }

  /**
   * The instance's own layers: everything but nested Mateu instances and slots. The library's
   * `#`-named layers (`#props`/`#prop:<p>`, `#flags`/`#flag:<p>`, `#placeholder`) are listed too,
   * but every reader skips them: they mirror component properties, never content.
   */
  ownLayers(node, out = []) {
    for (const child of node.children ?? []) {
      if (child.visible === false) continue
      if (this.slotName(child)) continue
      if (child.type === 'INSTANCE' && this.entryOf(child)) continue
      out.push(child)
      this.ownLayers(child, out)
    }
    return out
  }

  /**
   * The contract name of a slot layer, or null: a frame named `slot:<name>` (the library's own
   * spelling, a detached copy, or a sibling frame), or a native Figma slot — a node of type SLOT,
   * named after its frame, else after the SLOT property it is linked to (`slot:<name>#<id>`).
   */
  slotName(child) {
    const m = String(child.name ?? '').match(SLOT)
    if (m) return m[1]
    if (child.type !== 'SLOT') return null
    const ref = child.componentPropertyReferences?.slotContentId
    const fromRef = ref ? String(ref).replace(/#[^#]*$/, '').replace(/^slot:/, '') : null
    return fromRef || child.name || null
  }

  slotsOf(node, out = new Map()) {
    for (const child of node.children ?? []) {
      if (child.visible === false) continue
      const name = this.slotName(child)
      if (name) {
        out.set(name, [...(out.get(name) ?? []), ...(child.children ?? [])])
        continue
      }
      if (child.type === 'INSTANCE' && this.entryOf(child)) continue
      this.slotsOf(child, out)
    }
    return out
  }

  /**
   * Params read off an instance: variants; then its TEXT/BOOLEAN component properties (what the
   * designer sets in Figma's properties panel); then the `#config` layer (the plugin's fallback
   * for a prop Figma refuses as a property) and the text layers. A param already read is never read again from a lower
   * source, so a property bound to a text layer is one value, not two.
   */
  readParams(node, entry) {
    const params = []
    const seen = new Set()
    const push = (p) => {
      const key = `${p.name}#${p.index ?? 1}`
      if (seen.has(key)) return
      seen.add(key)
      params.push(p)
    }
    const known = Contract.params(entry)
    for (const [k, v] of Object.entries(this.variantsOf(node))) {
      if (entry.variants && k in entry.variants) push({ name: k, value: v, from: 'variant' })
    }
    for (const [key, prop] of Object.entries(node.componentProperties ?? {})) {
      if (!prop || (prop.type !== 'TEXT' && prop.type !== 'BOOLEAN')) continue
      const name = key.replace(/#[^#]*$/, '')
      const target = Contract.property(entry, name)
      if (!target) {
        this.warn(node, `property "${name}" is not a param of ${entry.name}`)
        continue
      }
      const value = String(prop.value ?? '')
      // unset: empty (a library made before every property was bound to a layer), or — since then —
      // a config property still showing its own name, the default its `#prop:` marker layer starts with
      if (value.trim() === '') continue
      if (!target.layer && value === name) continue
      // an untouched text property still shows the layer's placeholder
      if (target.layer && Contract.placeholders(entry, target.layer).has(value)) {
        seen.add(`${target.param}#${target.index}`)
        continue
      }
      push({ name: target.param, value, from: 'property', index: target.index })
    }
    const layers = this.ownLayers(node)
    const config = layers.find((l) => l.type === 'TEXT' && l.name === '#config')
    if (config) {
      for (const pair of String(config.characters ?? '').split(';')) {
        const m = pair.match(/^\s*([^=]+?)\s*=\s*(.*?)\s*$/)
        if (!m || m[2] === '') continue
        if (!known.has(m[1])) {
          this.warn(node, `#config key "${m[1]}" is not a param of ${entry.name}`)
          continue
        }
        push({ name: m[1], value: m[2], from: 'config' })
      }
    }
    for (const layer of layers) {
      if (layer.type !== 'TEXT' || layer.name.startsWith('#')) continue
      const param = entry.texts?.[layer.name]
      const text = layer.characters ?? ''
      if (!param || text === '' || Contract.placeholders(entry, layer.name).has(text)) continue
      const index = Number((layer.name.match(/(\d+)$/) ?? [])[1] ?? 1)
      push({ name: param, value: text, from: 'text', index })
    }
    return params
  }

  /** Converts an instance through its entry: an object, or `{into, value}` for page-level ones. */
  instance(node, entry, extraSlots = new Map()) {
    const y = entry.yaml
    if (!y) {
      this.warn(node, `${entry.name} has no YAML counterpart: ${entry.yamlNote ?? ''}`.trim())
      return null
    }
    const obj = {}
    if (!y.record) obj.type = y.type
    const schemaRoot = y.record ? this.schema.def(y.schema) : this.schema.def(y.type)
    const ctx = { obj, schemaRoot, node, entry }
    for (const [path, value] of Object.entries(y.set ?? {})) this.put(ctx, path, value, true)

    // slots first: a param may decorate what they hold (`whenTrue`)
    const slots = this.slotsOf(node)
    for (const [name, children] of extraSlots) slots.set(name, [...(slots.get(name) ?? []), ...children])
    for (const [name, children] of slots) {
      const spec = y.slots?.[name]
      if (!spec) {
        if (children.length) this.warn(node, `slot "${name}" is not a slot of ${entry.name}`)
        continue
      }
      const value = this.slotValue(children, spec)
      if (value !== undefined) this.put(ctx, spec.path, value, true)
    }

    const items = new Map()
    const lists = new Map()
    let drawnValue
    // each entry of a drawn menu opens the screen of the same name
    const menu = []
    for (const p of this.readParams(node, entry)) {
      const spec = y.params && p.name in y.params ? y.params[p.name] : p.name
      if (spec === null) {
        if (p.name === 'value') drawnValue = p.value
        if (p.name === 'menu' && y.type === 'AppShell') menu.push({ at: p.index ?? 1, link: { type: 'RouteLink', label: p.value, route: slugify(p.value) } })
        continue
      }
      const s = typeof spec === 'string' ? { path: spec } : spec
      if (s.whenTrue) {
        if (p.value === 'true') this.decorate(obj, s.whenTrue)
        if (!s.path) continue
      }
      if (p.name.startsWith('item.') && y.items) {
        const row = items.get(p.index) ?? {}
        row[p.name.substring(5)] = p.value
        items.set(p.index, row)
        continue
      }
      let value = p.value
      if (s.values) {
        if (!(value in s.values)) {
          this.warn(node, `${p.name}=${value} has no YAML value`)
          continue
        }
        value = s.values[value]
        if (value === null) continue
      }
      if (y.defaults && y.defaults[p.name] === p.value) continue
      if (s.parse) {
        const parsed = this.parse(s, value, ctx, p.name)
        if (parsed !== undefined) {
          this.put(ctx, s.path, parsed.value, true)
          if (parsed.labels) this.put(ctx, s.labels, parsed.labels, true)
        }
        continue
      }
      if (s.list) {
        const all = lists.get(s.path) ?? []
        all.push(s.key ? { [s.key]: value } : value)
        lists.set(s.path, all)
        continue
      }
      if (s.component) value = { ...s.component, [s.key]: value }
      if (this.put(ctx, s.path, value) && s.set) {
        for (const [path, constant] of Object.entries(s.set)) this.put(ctx, path, constant, true)
      }
    }
    if (this.drawnValues && drawnValue !== undefined && this.drawn && obj.id) this.drawn[obj.id] = drawnValue
    for (const [path, all] of lists) this.put(ctx, path, all, true)
    if (items.size) this.put(ctx, y.items, [...items.keys()].sort((a, b) => a - b).map((k) => items.get(k)), true)
    if (menu.length) obj.menu = menu.sort((a, b) => a.at - b.at).map((m) => m.link)
    if (ACTION_NEEDS_ID.has(y.type) && obj.actionLabel && !obj.actionId) {
      this.advise(node, `the action "${obj.actionLabel}" has no actionId, so it is not shown: set the actionId property`)
    }
    if (y.record && !y.into) this.parts.set(obj, { node, name: entry.name, schema: y.schema })
    return y.into ? { into: y.into, value: obj } : obj
  }

  /** Sets `value` at the dotted `path` of the object being built, typed by the schema. */
  put(ctx, path, value, trusted = false) {
    const target = this.schema.resolve(ctx.schemaRoot, path, (prefix) => this.typeAt(ctx.obj, prefix))
    if (!target) {
      this.warn(ctx.node, `${ctx.entry.name}: "${path}" is not in the schema`)
      return false
    }
    let v = value
    if (!trusted && typeof v === 'string') {
      v = this.coerce(v, target, ctx, path)
      if (v === undefined) return false
    }
    const segs = path.split('.')
    let o = ctx.obj
    for (const seg of segs.slice(0, -1)) {
      if (!isObject(o[seg])) o[seg] = {}
      o = o[seg]
    }
    o[segs[segs.length - 1]] = v
    return true
  }

  typeAt(obj, prefix) {
    let o = obj
    for (const seg of prefix ? prefix.split('.') : []) o = isObject(o) ? o[seg] : undefined
    return isObject(o) ? o.type : undefined
  }

  coerce(text, target, ctx, path) {
    const t = target.type
    if (t === 'boolean') {
      if (text !== 'true' && text !== 'false') {
        this.warn(ctx.node, `${path}: "${text}" is not a boolean`)
        return undefined
      }
      return text === 'true' ? true : undefined // false is every boolean's default
    }
    if (t === 'integer' || t === 'number') {
      const n = Number(text)
      if (Number.isNaN(n) || (t === 'integer' && !Number.isInteger(n))) {
        this.warn(ctx.node, `${path}: "${text}" is not a${t === 'integer' ? 'n integer' : ' number'}`)
        return undefined
      }
      return n
    }
    if (target.enum && !target.enum.includes(text)) {
      this.warn(ctx.node, `${path}: "${text}" is not one of ${target.enum.join(', ')}`)
      return undefined
    }
    return text
  }

  /** A param whose text has a syntax of its own (`parse:` in a param spec); undefined = nothing to write. */
  parse(spec, text, ctx, param) {
    const done = (value, problems, extra) => {
      for (const m of problems) this.warn(ctx.node, `${param}: ${m}`)
      return value === undefined || (Array.isArray(value) && !value.length) ? undefined : { value, ...extra }
    }
    switch (spec.parse) {
      case 'options': {
        const { options, problems } = parseOptions(text)
        return done(options, problems)
      }
      case 'chartData': {
        const { chartData, problems } = parseChartData(text)
        return done(chartData, problems)
      }
      case 'series': {
        const { chartData, problems } = parseChartData(text)
        return done(chartData?.datasets[0].data, problems, { labels: chartData?.labels })
      }
      case 'pairs': {
        const { chartData, problems } = parseChartData(text)
        const pairs = chartData?.labels.map((l, i) => ({ [spec.label]: l, [spec.value]: chartData.datasets[0].data[i] }))
        return done(pairs, problems)
      }
      case 'records': {
        const { records, problems } = parseRecords(text, spec.fields, this.fieldTypes(ctx, spec.path, spec.fields))
        return done(records, problems)
      }
      case 'groups': {
        const types = this.fieldTypes(ctx, `${spec.path}.${spec.items}`, spec.fields)
        const { groups, problems } = parseGroups(text, spec.fields, types)
        const value = groups.map((g) => ({ [spec.group]: g.head, ...(g.items.length ? { [spec.items]: g.items } : {}) }))
        return done(value, problems)
      }
      case 'tree': {
        const { root, problems } = parseTree(text, spec.fields)
        return done(root, problems)
      }
      default:
        return done(undefined, [`no parser "${spec.parse}"`])
    }
  }

  /** What the schema types each field of the list at `path` as. */
  fieldTypes(ctx, path, fields) {
    return Object.fromEntries(fields.map((f) => [f, this.schema.resolve(ctx.schemaRoot, `${path}.${f}`)?.type]))
  }

  /** Sets `attrs` on every FormField under `obj` (a section's `propertyList`). */
  decorate(obj, attrs) {
    const walk = (v) => {
      if (Array.isArray(v)) return v.forEach(walk)
      if (!isObject(v)) return
      if (v.type === 'FormField') Object.assign(v, attrs)
      Object.values(v).forEach(walk)
    }
    walk(obj)
  }

  slotValue(children, spec) {
    let items = this.nodes(children, PART_SLOTS[spec.path])
    if (spec.flatten) {
      items = items.flatMap((c) => (c.type === 'HorizontalLayout' && Array.isArray(c.content) ? c.content : [c]))
    }
    if (items.length === 0) return undefined
    if (spec.wrap) return { type: spec.wrap, [CONTAINER_KEY[spec.wrap] ?? 'content']: items }
    if (spec.many) return items
    return items.length === 1 ? items[0] : { type: 'VerticalLayout', content: items }
  }

  // ── nodes ────────────────────────────────────────────────────────────────────────────────

  /**
   * Converts a list of layers; page-level ones are collected, not returned. `part` is the piece the
   * slot is made of (a guided process is made of steps): a piece anywhere else is not a component,
   * so its content is taken in its place, and anything else in such a slot is said.
   */
  nodes(children, part) {
    const out = []
    const list = children.filter((c) => c.visible !== false)
    for (const child of list) {
      const v = this.node(child)
      if (v === null || v === undefined) continue
      if (isObject(v) && v.into) {
        this.into.push(v)
        continue
      }
      const piece = isObject(v) ? this.parts.get(v) : undefined
      if (piece && piece.schema !== part) {
        this.warn(piece.node, `it only works inside its slot of the page template: its content is read in its place`)
        const inside = v.content
        if (inside !== undefined) out.push(...(Array.isArray(inside) ? inside : [inside]))
        continue
      }
      if (part && !piece) this.advise(child, `it is in a slot made of Mateu/Page Templates/${part}, so it may not be shown: put it inside one`)
      out.push(v)
    }
    return out
  }

  node(node) {
    if (node.visible === false || node.name.startsWith('#')) return null
    const partial = node.name.match(PARTIAL)
    if (partial) return this.partial(node, partial[1])
    if (node.type === 'INSTANCE') {
      const entry = this.entryOf(node)
      if (entry) return this.instance(node, entry)
      this.warn(node, `instance of "${this.componentName(node) ?? node.componentId}" is not a Mateu component`)
      return this.frame(node)
    }
    if (node.type === 'TEXT') return this.text(node)
    // a SLOT out of its instance (a detached copy) is a frame like any other
    if (['FRAME', 'GROUP', 'SECTION', 'COMPONENT', 'SLOT'].includes(node.type)) return this.frame(node)
    if (DECORATION.has(node.type)) return null // shapes, vectors, images
    this.warn(node, `a ${node.type} layer is not read (no Mateu counterpart)`)
    return null
  }

  text(node) {
    const text = node.characters ?? ''
    if (text.trim() === '') return null
    const size = node.style?.fontSize ?? 0
    const out = { type: 'Text' }
    if (size >= 24) out.container = 'h2'
    else if (size >= 18) out.container = 'h3'
    out.text = text
    return out
  }

  frame(node) {
    const children = this.nodes(node.children ?? [])
    if (children.length === 0) return null
    const named = ['FormLayout', 'HorizontalLayout', 'VerticalLayout'].find((t) => node.name === t)
    const type = named ?? (node.layoutMode === 'HORIZONTAL' ? 'HorizontalLayout' : 'VerticalLayout')
    return { type, content: children }
  }

  /**
   * A `partial:<name>` frame: written once to partials/<slug>.yaml and referenced by that SAME slug
   * (the server reads `partials/<ref>.yaml` literally, so a ref in words would name no file). Two
   * names that slugify alike get distinct files (`-2`), like screens.
   */
  partial(node, name) {
    const key = name.trim()
    let slug = this.partialSlugs.get(key)
    if (!slug) {
      const base = slugify(key)
      const items = this.nodes(node.children ?? [])
      const value = items.length === 1 ? items[0] : { content: items }
      // two spellings of one name (`Species List` / `species-list`) drawing the same content are the
      // same partial: one file, one ref — only different content gets its own `-2` file
      const same = this.partials.get(base)
      if (same && JSON.stringify(same.value) === JSON.stringify(value)) {
        this.partialSlugs.set(key, base)
        return { type: 'Partial', ref: base }
      }
      slug = base
      const used = new Set(this.partialSlugs.values())
      for (let i = 2; used.has(slug); i++) slug = `${base}-${i}`
      this.partialSlugs.set(key, slug)
      if (slug !== key) this.warn(node, `partial "${key}" is written as partials/${slug}.yaml and referenced as "${slug}"`)
      this.partials.set(slug, { frame: node.name, nodeId: node.id, value })
    }
    return { type: 'Partial', ref: slug }
  }

  // ── screens ──────────────────────────────────────────────────────────────────────────────

  screen(node) {
    this.into = []
    this.drawn = {}
    let page
    const entry = this.entryOf(node)
    if (entry && entry.kind === 'pageTemplate' && entry.yaml) {
      page = this.instance(node, entry)
    } else if (entry && entry.yaml?.type === 'AppShell') {
      return this.instance(node, entry)
    } else if (node.type === 'INSTANCE') {
      if (entry && entry.kind === 'pageTemplate') this.warn(node, `${entry.name}: ${entry.yamlNote}`)
      page = { type: 'Form', content: this.nodes([node]) }
    } else {
      const children = (node.children ?? []).filter((c) => c.visible !== false)
      const template = children.find((c) => this.isTemplate(c) && this.entryOf(c).yaml)
      const slots = new Map()
      const rest = []
      for (const c of children) {
        if (c === template) continue
        const m = c.name.match(SLOT)
        if (m) slots.set(m[1], [...(slots.get(m[1]) ?? []), ...(c.children ?? [])])
        else rest.push(c)
      }
      if (rest.length) slots.set('content', [...(slots.get('content') ?? []), ...rest])
      if (template) {
        page = this.instance(template, this.entryOf(template), slots)
      } else {
        const deep = this.deepTemplate(children)
        if (deep) this.warn(deep, `${this.entryOf(deep).name} is inside a frame of the screen, so it is read as content: put the page template straight inside the screen frame to fill it`)
        page = { type: 'Form' }
        const toolbar = this.slotValue(slots.get('toolbar') ?? [], { many: true, flatten: true })
        if (toolbar) page.toolbar = toolbar
        const content = this.nodes(slots.get('content') ?? [])
        if (content.length) page.content = content
        for (const name of slots.keys()) {
          if (name !== 'toolbar' && name !== 'content') this.warn(node, `a free page has no slot "${name}"`)
        }
      }
    }
    if (!page) return null
    for (const { into, value } of this.into) this.applyInto(page, into, value)
    return page
  }

  /** A page-template instance below the screen's direct children (inside a wrapper frame), or null. */
  deepTemplate(children) {
    for (const c of children) {
      if (c.visible === false || c.type === 'INSTANCE') continue
      for (const g of c.children ?? []) {
        if (g.visible === false) continue
        if (this.isTemplate(g) && this.entryOf(g).yaml) return g
        const deeper = this.deepTemplate([g])
        if (deeper) return deeper
      }
    }
    return null
  }

  applyInto(page, into, value) {
    if (into === 'page') {
      for (const [k, v] of Object.entries(value)) {
        if (Array.isArray(v) && Array.isArray(page[k])) page[k] = [...v, ...page[k]]
        else if (page[k] === undefined) page[k] = v
      }
      return
    }
    const list = into.replace(/^page\./, '')
    page[list] = [...(page[list] ?? []), value]
  }

  /** A page's keys in the order people read a page in; its components tidied. */
  page(page) {
    const order = ['$schema', 'type', 'title', 'subtitle', 'overline', 'toolbar', 'template', 'banners', 'content']
    const out = {}
    for (const k of order) if (page[k] !== undefined) out[k] = this.tidy(page[k])
    for (const [k, v] of Object.entries(page)) if (!(k in out)) out[k] = this.tidy(v)
    return out
  }
}

// '-'s off both ends, in linear time (a /^-+|-+$/g regex backtracks on a long run of dashes)
function trimDashes(s) {
  let start = 0
  let end = s.length
  while (start < end && s[start] === '-') start++
  while (end > start && s[end - 1] === '-') end--
  return s.slice(start, end)
}
