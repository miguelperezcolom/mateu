/**
 * Local answers (protocol.md §2 `_offline-pack`, §4): with an offline pack and the records the
 * device holds, build the UIIncrement the SERVER would have sent — so the renderer draws an offline
 * listing / record / form with its ordinary code and never knows the difference.
 *
 *  - list: the pack's `list` as it is (rows left out); the listing's own OnLoad then asks for
 *    `search`, answered by `answerSearch` with the same rows, total and `_rowNumber`s as online.
 *  - view / edit / create: the pack's template bound to a record — every `templateId` in it
 *    replaced by the record's key (routes, ids, titles) and the record's values laid over the
 *    fragment `state` (the templates carry no value of any real record).
 *  - save / create / delete: `changeForSave` etc. validate with the template's own validations
 *    (the conditions the online form evaluates, run by the sandboxed expression evaluator) — or,
 *    when the template declares none, its required fields — and answer the change to record.
 *
 * Portable: relative imports only (`expression.ts` has none), types erased.
 */
import { evaluate } from '../ui/expression.ts'
import { chromeText } from '../ui/chromeTexts.ts'
import { changedFieldsBetween } from './merge.ts'
import { offlineSearch, type OfflineCriterion, type OfflineFieldType, type OfflineSearchSpec, type Row } from './offlineSearch.ts'
import type { LocalChange } from './localChanges.ts'
import type { OfflineLookup, OfflinePack, StoredRecord } from './types.ts'
import type UIIncrement from '../../../shared/apiClients/dtos/UIIncrement.ts'
import type { UIFragmentAction } from '../../../shared/apiClients/dtos/UIFragmentAction.ts'

/** The wire's fragment action (its enum is type-only here: this module loads without the DTOs). */
const REPLACE = 'Replace' as unknown as UIFragmentAction // i18n-ok: protocol value

export type OfflineRouteKind = 'list' | 'view' | 'edit' | 'create'

export interface OfflineRoute {
    kind: OfflineRouteKind
    key?: string
}

type Json = Record<string, unknown>

export const trimSlashes = (s: string): string => {
    let start = 0
    let end = s.length
    while (start < end && s[start] === '/') start++
    while (end > start && s[end - 1] === '/') end--
    return s.slice(start, end)
}

/** Which local answer a route needs: `{pack}` list, `{pack}/new`, `{pack}/{key}`, `{pack}/{key}/edit`. */
export const offlineRouteOf = (pack: Pick<OfflinePack, 'route'>, route: string): OfflineRoute | null => {
    const base = trimSlashes(pack.route)
    const path = trimSlashes(route.split('?')[0])
    if (path !== base && !path.startsWith(`${base}/`) && base !== '') return null
    const rest = trimSlashes(base === '' ? path : path.slice(base.length))
    if (rest === '') return { kind: 'list' }
    const parts = rest.split('/').map(decodeURIComponent)
    if (parts.length === 1) return parts[0] === 'new' ? { kind: 'create' } : { kind: 'view', key: parts[0] }
    if (parts.length === 2 && parts[1] === 'edit') return { kind: 'edit', key: parts[0] }
    return null
}

const clone = <T>(v: T): T => (v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)) as T)

/** Every string equal to / containing the template id gets the key (structurally, not on the JSON text). */
const replaceTemplateId = (value: unknown, templateId: string, key: string): unknown => {
    if (typeof value === 'string') return value.includes(templateId) ? value.split(templateId).join(key) : value
    if (Array.isArray(value)) return value.map((v) => replaceTemplateId(v, templateId, key))
    if (value && typeof value === 'object') {
        const out: Json = {}
        for (const [k, v] of Object.entries(value as Json)) out[k] = replaceTemplateId(v, templateId, key)
        return out
    }
    return value
}

/** Binds a template answer to one record (null record = a blank create form). */
export const bindTemplate = (template: unknown, templateId: string, key: string | null, record: Row | null): UIIncrement | null => {
    if (!template) return null
    const bound = (key === null ? clone(template) : replaceTemplateId(clone(template), templateId, key)) as UIIncrement
    if (!record) return bound
    const fragments = bound.fragments ?? []
    let applied = false
    for (const f of fragments) {
        if (f.state && typeof f.state === 'object') {
            f.state = { ...f.state, ...record }
            applied = true
        }
    }
    const first = fragments.find((f) => f.component)
    if (!applied && first) first.state = { ...record }
    return bound
}

/** The local answer of a LOAD of `route` (null: not a route the pack can answer, or no such record). */
export const answerLoad = (pack: OfflinePack, route: string, record: StoredRecord | null): UIIncrement | null => {
    const at = offlineRouteOf(pack, route)
    if (!at) return null
    if (at.kind === 'list') return clone(pack.list) as UIIncrement
    if (at.kind === 'create') return bindTemplate(pack.create, pack.templateId, null, null)
    if (!record || record.deleted) return null
    return bindTemplate(at.kind === 'view' ? pack.view : pack.edit, pack.templateId, record.key, record.record)
}

// ---------------------------------------------------------------------------------------------
// search
// ---------------------------------------------------------------------------------------------

const walk = (node: unknown, visit: (n: Json) => void): void => {
    if (Array.isArray(node)) node.forEach((n) => walk(n, visit))
    else if (node && typeof node === 'object') {
        visit(node as Json)
        Object.values(node as Json).forEach((v) => walk(v, visit))
    }
}

/** The id of the listing in the pack's list answer (the key its search data goes under). */
export const crudIdOf = (pack: Pick<OfflinePack, 'list'>): string => {
    let id: string | undefined
    walk(pack.list, (n) => {
        const meta = n['metadata'] as Json | undefined
        if (!id && meta && (meta['type'] === 'Crud' || meta['type'] === 'Crudl') && typeof n['id'] === 'string') id = n['id'] as string
    })
    return id ?? 'crud'
}

const RANGE = new Set(['dateRange', 'numberRange', 'dateTimeRange'])

const fieldTypeOf = (f: NonNullable<OfflinePack['filters']>[number]): OfflineFieldType => {
    if (Array.isArray(f.options) && f.options.length > 0) return 'enum'
    switch (f.dataType) {
        case 'booleanPrimitive': case 'integerPrimitive': case 'numberPrimitive': return f.dataType
        case 'integer': return 'integer'
        case 'number': case 'money': return 'number'
        case 'bool': case 'boolean': return 'boolean'
        case 'date': return 'date'
        case 'dateTime': return 'datetime'
        case 'time': return 'time'
        default: return 'string'
    }
}

/** What the pack says of the records' fields, for `offlineSearch`. */
export const searchSpecOf = (pack: OfflinePack): OfflineSearchSpec => {
    const fields: Record<string, OfflineFieldType> = {}
    const enums: Record<string, string[]> = {}
    for (const f of pack.filters ?? []) {
        fields[f.fieldId] = fieldTypeOf(f)
        if (fields[f.fieldId] === 'enum') {
            enums[f.fieldId] = (f.options as unknown[]).map((o) => String((o as Json)?.['value'] ?? o))
        }
    }
    Object.assign(fields, pack.fieldTypes ?? {})
    return { fields, enums, searchable: pack.searchable ?? [] }
}

const blank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')

/** A multi-select value: a list (live client) or a comma-joined string (URL restore); else null. */
const multiValues = (raw: unknown): string[] | null => {
    if (Array.isArray(raw)) return raw.map(String).filter((v) => v.trim() !== '')
    if (typeof raw === 'string' && raw.includes(',')) return raw.split(',').map((v) => v.trim()).filter((v) => v !== '')
    return null
}

/**
 * The search request a listing's state makes (Java `FilterCriteriaBuilder`): range filters from
 * `<field>_from`/`_to` (both → between, one → gte/lte), enum multi-selects → `in`, everything else
 * a plain filter value; the grid's sort `{fieldId, direction}`, `page`, `size`.
 */
export const searchQueryOf = (pack: OfflinePack, state: Row = {}) => {
    const filters: Row = {}
    const criteria: OfflineCriterion[] = []
    const spec = searchSpecOf(pack)
    for (const f of pack.filters ?? []) {
        const id = f.fieldId
        const type = spec.fields?.[id]
        if (RANGE.has(f.stereotype ?? '') || type === 'date' || type === 'datetime') {
            const from = blank(state[`${id}_from`]) ? null : state[`${id}_from`]
            const to = blank(state[`${id}_to`]) ? null : state[`${id}_to`]
            if (from !== null && to !== null) criteria.push({ field: id, operator: 'between', values: [from, to] })
            else if (from !== null) criteria.push({ field: id, operator: 'gte', values: [from] })
            else if (to !== null) criteria.push({ field: id, operator: 'lte', values: [to] })
            continue
        }
        const many = type === 'enum' ? multiValues(state[id]) : null
        if (many) {
            if (many.length > 0) criteria.push({ field: id, operator: 'in', values: many })
            continue
        }
        if (id in state) filters[id] = state[id]
    }
    const rawSort = Array.isArray(state['sort']) ? (state['sort'] as Json[]) : []
    const sort = rawSort.map((s) => ({ field: String(s['fieldId'] ?? s['field'] ?? ''), direction: String(s['direction'] ?? 'ascending') }))
    return {
        searchText: typeof state['searchText'] === 'string' ? state['searchText'] : '',
        filters,
        criteria,
        sort,
        page: typeof state['page'] === 'number' ? state['page'] : 0,
        size: typeof state['size'] === 'number' ? state['size'] : 0,
    }
}

/** The local answer of the listing's `search` action. */
export const answerSearch = (pack: OfflinePack, records: StoredRecord[], state: Row = {}, initiatorComponentId?: string): UIIncrement => {
    const query = searchQueryOf(pack, state)
    const rows = records.filter((r) => !r.deleted).map((r) => r.record)
    const result = offlineSearch(rows, query, searchSpecOf(pack))
    const content = result.rows.map((row, i) => ({ ...row, _rowNumber: result.pageNumber * result.pageSize + i }))
    return {
        messages: [],
        commands: [],
        banners: undefined,
        appendBanners: undefined,
        appData: undefined,
        appState: undefined,
        fragments: [{
            targetComponentId: initiatorComponentId,
            containerId: undefined,
            component: undefined,
            state: undefined,
            action: REPLACE,
            data: {
                [crudIdOf(pack)]: {
                    page: { content, pageNumber: result.pageNumber, pageSize: result.pageSize, totalElements: result.total },
                },
            },
        }],
    }
}

// ---------------------------------------------------------------------------------------------
// lookups (`search-<field>`) answered from another local dataset
// ---------------------------------------------------------------------------------------------

/** The local dataset that answers field `fieldId`'s lookup, as the pack names it (null: none). */
export const lookupOf = (pack: Pick<OfflinePack, 'lookups'>, fieldId: string): OfflineLookup | null => {
    const l = pack.lookups?.[fieldId]
    if (!l) return null
    return typeof l === 'string' ? { dataset: l } : l
}

/** `search-<field>` (and `search-<grid>-<column>`): the field whose lookup it is. */
export const lookupFieldOfAction = (actionId: string): string | null =>
    actionId.startsWith('search-') ? actionId.slice('search-'.length) : null

const LABEL_FIELDS = ['name', 'title', 'label', 'description']

const labelOf = (row: Row, lookup: OfflineLookup, key: string): string => {
    const field = lookup.labelField ?? LABEL_FIELDS.find((f) => typeof row[f] === 'string' && row[f] !== '')
    const v = field ? row[field] : undefined
    return v === null || v === undefined ? key : String(v)
}

/** What a lookup shows of the record `key` of its dataset (the key itself when the device has no such record). */
export const lookupLabelOf = (lookup: OfflineLookup, key: string, row: Row | null): string => (row ? labelOf(row, lookup, key) : key)

/** The keys a record's lookup fields hold (a single value or a list), per field — what a view must label. */
export const lookupKeysOf = (pack: Pick<OfflinePack, 'lookups'>, record: Row): { field: string; lookup: OfflineLookup; keys: string[] }[] => {
    const out: { field: string; lookup: OfflineLookup; keys: string[] }[] = []
    for (const field of Object.keys(pack.lookups ?? {})) {
        const lookup = lookupOf(pack, field)
        const raw = record[field]
        if (!lookup || raw === null || raw === undefined || raw === '') continue
        const keys = (Array.isArray(raw) ? raw : [raw]).filter((v) => v !== null && v !== undefined && v !== '').map(String)
        if (keys.length > 0) out.push({ field, lookup, keys })
    }
    return out
}

/**
 * The data the server lays next to a record view / edit form for each lookup field
 * (`LookupFieldDataWriter`): `<field>-label` — what the read-only field shows — and `<field>` — the
 * selected options, for the editable one. A template drawn from an empty record carries neither.
 */
export const withLookupData = (answer: UIIncrement | null, labelled: { field: string; options: { value: string; label: string }[] }[]): UIIncrement | null => {
    if (!answer || labelled.length === 0) return answer
    const data: Json = {}
    for (const { field, options } of labelled) {
        if (options.length === 0) continue
        const label = options.map((o) => o.label).join(', ')
        data[`${field}-label`] = label
        data[field] = { searchSignature: label, pageSize: options.length, pageNumber: 0, totalElements: options.length, content: options }
    }
    for (const f of answer.fragments ?? []) {
        if (f.component || (f.state && typeof f.state === 'object')) f.data = { ...((f.data as Json | undefined) ?? {}), ...data }
    }
    return answer
}

/**
 * What a record is called on its own view, as online: the pack's `titleField` (the field its
 * `toString()` returns) — else the first of title / name / label / description — else its key.
 */
export const recordTitleOf = (pack: Pick<OfflinePack, 'titleField'>, record: Row, key: string): string => {
    const fields = pack.titleField ? [pack.titleField, ...LABEL_FIELDS] : LABEL_FIELDS
    for (const f of fields) if (typeof record[f] === 'string' && record[f] !== '') return record[f] as string
    return key
}

/**
 * The local answer of a lookup search: the named dataset's records searched with the SAME rules as a
 * listing (every word contained, case-insensitive) over their text values — or the lookup's own
 * `searchable` fields — answered like the server's `SearchFieldActionRunner`: `data[<field>]` = a
 * page of options `{value, label}` (value = the record's key).
 */
export const answerLookupSearch = (
    fieldId: string,
    lookup: OfflineLookup,
    keyField: string,
    records: StoredRecord[],
    parameters: Row = {},
    initiatorComponentId?: string,
): UIIncrement => {
    const rows = records.filter((r) => !r.deleted).map((r) => r.record)
    const searchable = lookup.searchable ?? [...new Set(rows.flatMap((r) =>
        Object.entries(r).filter(([k, v]) => !k.startsWith('_') && (typeof v === 'string' || typeof v === 'number')).map(([k]) => k)))]
    const result = offlineSearch(rows, {
        searchText: typeof parameters['searchText'] === 'string' ? parameters['searchText'] : '',
        page: typeof parameters['page'] === 'number' ? parameters['page'] : 0,
        size: typeof parameters['size'] === 'number' ? parameters['size'] : 0,
    }, { searchable })
    const content = result.rows.map((row) => {
        const key = String(row[keyField] ?? '')
        return { value: key, label: labelOf(row, lookup, key) }
    })
    return {
        messages: [], commands: [], banners: undefined, appendBanners: undefined, appData: undefined, appState: undefined,
        fragments: [{
            targetComponentId: initiatorComponentId, containerId: undefined, component: undefined, state: undefined,
            action: REPLACE,
            data: { [fieldId]: { content, pageNumber: result.pageNumber, pageSize: result.pageSize, totalElements: result.total } },
        }],
    }
}

// ---------------------------------------------------------------------------------------------
// writes
// ---------------------------------------------------------------------------------------------

interface ValidationRule { condition: string; fieldId?: string; message?: string }

/** The validations a template declares (component level and per field), plus its required fields. */
const rulesOf = (template: unknown): { validations: ValidationRule[]; required: string[] } => {
    const validations: ValidationRule[] = []
    const required: string[] = []
    walk(template, (n) => {
        if (Array.isArray(n['validations'])) {
            for (const v of n['validations'] as Json[]) {
                if (typeof v?.['condition'] === 'string') {
                    validations.push({
                        condition: v['condition'] as string,
                        fieldId: (v['fieldId'] as string | undefined) ?? (n['fieldId'] as string | undefined),
                        message: v['message'] as string | undefined,
                    })
                }
            }
        }
        if (n['type'] === 'FormField' && n['required'] === true && typeof n['fieldId'] === 'string') required.push(n['fieldId'] as string)
    })
    return { validations, required }
}

/**
 * The template's validation run over `state` → field id → message (empty = valid). A condition that
 * cannot be evaluated (a `${…}` template, a syntax the sandbox refuses) is skipped: the server checks
 * every change again before running it (`ServerConstraintCheck`), so this is only the early answer.
 */
export const validateLocally = (template: unknown, state: Row, lang?: string): Record<string, string> => {
    const { validations, required } = rulesOf(template)
    const errors: Record<string, string> = {}
    const context = { state, data: {}, appState: {}, appData: {}, component: {} }
    for (const v of validations) {
        if (v.condition.includes('${')) continue
        let ok: unknown
        try {
            ok = evaluate(v.condition, context)
        } catch {
            continue
        }
        if (!ok) {
            for (const field of (v.fieldId ?? '_component').split(',')) {
                errors[field] ??= v.message && !v.message.includes('${') ? v.message : chromeText('fieldRequired', lang)
            }
        }
    }
    if (validations.length === 0) {
        for (const field of required) if (blank(state[field]) && !errors[field]) errors[field] = chromeText('fieldRequired', lang)
    }
    return errors
}

export type WriteAnswer =
    | { ok: true; change: LocalChange }
    | { ok: false; fieldErrors: Record<string, string> }

/** The record a form state holds: the state's fields the record had (or the template's form shows). */
const recordFromState = (state: Row, known: Row | null, template: unknown): Row => {
    const formFields = new Set<string>()
    walk(template, (n) => {
        if (n['type'] === 'FormField' && typeof n['fieldId'] === 'string') formFields.add(n['fieldId'] as string)
    })
    const out: Row = { ...(known ?? {}) }
    for (const [k, v] of Object.entries(state)) {
        if (k.startsWith('_')) continue
        if ((known && k in known) || formFields.has(k) || (!known && formFields.size === 0)) out[k] = v
    }
    return out
}

/** Saving the edit form of `stored` with `state`. */
export const changeForSave = (pack: OfflinePack, stored: StoredRecord, state: Row, lang?: string): WriteAnswer => {
    const fieldErrors = validateLocally(pack.edit, state, lang)
    if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors }
    const record = recordFromState(state, stored.record, pack.edit)
    return { ok: true, change: { op: 'update', key: stored.key, record, changedFields: changedFieldsBetween(stored.base ?? stored.record, record) } }
}

/** Creating a record from the create form's `state` (the key is made when the change is recorded). */
export const changeForCreate = (pack: OfflinePack, state: Row, lang?: string): WriteAnswer => {
    const fieldErrors = validateLocally(pack.create, state, lang)
    if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors }
    return { ok: true, change: { op: 'create', record: recordFromState(state, null, pack.create) } }
}

/** Deleting the records `keys` (the listing's selection). */
export const changesForDelete = (keys: string[]): LocalChange[] => keys.map((key) => ({ op: 'delete', key }))

/** Whether the pack answers `actionId` offline (anything else needs a connection). */
export const answersOffline = (pack: OfflinePack, actionId: string): boolean => {
    if (actionId === '' || actionId === '__load__' || (pack.offlineActions ?? []).includes(actionId)) return true
    const field = lookupFieldOfAction(actionId)
    return field !== null && lookupOf(pack, field) !== null
}
