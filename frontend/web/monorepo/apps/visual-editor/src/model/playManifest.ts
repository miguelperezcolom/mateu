import { parseSpec } from './specYaml'
import { parseSources, parseTypes, withSampleFiles, type FieldTypeEntry, type ProjectFile } from './projectIndex'
import { isRoutesYaml, parseRoutes, flattenRoutes } from './routesModel'
import { catalogueOf, environmentName, offlineManifest, parseTranslationsFile, type TranslationsFile } from './translationsModel'
import { lowerCatalogue } from '@infra/ui/actionCatalogue.ts'
import { withoutAccessKeys } from '@infra/expander/accessKeys.ts'
import { inlineReferences } from './inlineReferences'
import { parseComponentCatalogue } from './componentCatalogue'

/**
 * The manifest play mode runs the mount from: the same "specs mode" shape a static bundle ships
 * (`libs/mateu/.../bundleStore`), built from the files AS EDITED — so playing shows this minute's
 * screens, not the last deploy. A definition-only route is expanded in the browser; a route with a
 * view model is not in it and falls through to the preview backend, if there is one.
 *
 * Unlike the export (`exportBundle.ts`, which mirrors the server exporter's output), the route table
 * here is normalised to what the runtime reads: nested children flattened to their absolute route,
 * `layout:` (the canonical key) read as the `definition`, a bare `data: name` turned into `{ref}`,
 * and definitions keyed by their path — app shells included, since the shell is what play opens on.
 */
export interface PlayManifest {
    staticOnly: true
    generatedAt: string
    routes: { routes: PlayRoute[] }
    sources?: { sources: unknown[] }
    /** The ACTION catalogue (every `type: Actions` file), lowered exactly as the server ships it. */
    actions?: unknown[]
    /** The field types (`types.yaml`) the definitions reference by `fieldType:` — expanded in the
     *  browser like the definitions themselves. */
    types?: { types: FieldTypeEntry[] }
    /** Play is a design session: the sources answer with their SAMPLE data (the visual editor's rule). */
    mockSources: true
    definitions: Record<string, unknown>
    /** locale → key → text: the shared runtime resolves `${i18n.…}` with it, as for a static bundle. */
    translations?: Record<string, Record<string, string>>
}

export interface PlayRoute {
    route: string
    definition?: string
    viewModel?: string
    fixedParams?: Record<string, unknown>
    defaultParams?: Record<string, unknown>
    /** Literal seeds (`state:` / `appState:`), applied by the runtime at the defaults' level. */
    state?: Record<string, unknown>
    appState?: Record<string, unknown>
    data?: Record<string, unknown>
}

/**
 * `showAll` is for Play: it has no identity to check the access rules against, so it takes them off and shows
 * everything (with them on, the runtime answers "Not found", as it must). An export keeps them, so a
 * bundle never ships what they withhold.
 */
export function buildPlayManifest(files: ProjectFile[], generatedAt = new Date().toISOString(), showAll = false): PlayManifest {
    const routes: PlayRoute[] = []
    const definitions: Record<string, unknown> = {}
    const sources: unknown[] = []
    const catalogues: TranslationsFile[] = []
    const actions: unknown[] = []
    const types: FieldTypeEntry[] = []
    const sampleFiles = new Set<string>()
    for (const f of files ?? []) {
        const obj = parseObject(f.content)
        if (obj && (obj.type === 'Sources' || (!obj.type && Array.isArray(obj.sources)))) {
            for (const e of parseSources(f.content)) if (typeof e.sampleFile === 'string') sampleFiles.add(normalizePath(e.sampleFile))
        }
    }
    for (const f of files ?? []) {
        if (sampleFiles.has(normalizePath(f.path))) continue // a source's sample data, not a definition
        if (isRoutesYaml(f.content)) { routes.push(...flattenRoutes(parseRoutes(f.content).routes).map(toPlayRoute)); continue }
        // a message catalogue travels as the manifest's `translations`; an environment re-points the
        // server's sources and means nothing here — neither is a screen
        const catalogue = parseTranslationsFile(f.path, f.content)
        if (catalogue) { catalogues.push(catalogue); continue }
        if (environmentName(f.path, f.content) || offlineManifest(f.content)) continue
        const obj = parseObject(f.content)
        if (!obj || obj.type === 'UI' || obj.type === 'Project') continue // unreadable, the mount or the project descriptor
        if (obj.type === 'Sources' || (!obj.type && Array.isArray(obj.sources))) sources.push(...withSampleFiles(parseSources(f.content), files))
        else if (obj.type === 'Types' || (!obj.type && Array.isArray(obj.types))) types.push(...parseTypes(f.content))
        else if (obj.type === 'Actions') actions.push(...((obj.actions as unknown[]) ?? []))
        // the business component catalogue is inlined where it is referenced, not a screen
        else if (parseComponentCatalogue(f.content)) continue
        // a partial and a business-component reference are inlined from the project's files: the
        // browser's expander knows neither (Play showed "Unknown metadata type Partial")
        else definitions[normalizePath(f.path)] = showAll ? withoutAccessKeys(inlineReferences(obj, files)) : inlineReferences(obj, files)
    }
    const lowered = lowerCatalogue(actions)
    const manifest: PlayManifest = {
        staticOnly: true, generatedAt, routes: { routes },
        sources: sources.length ? { sources } : undefined,
        types: types.length ? { types } : undefined,
        mockSources: true,
        ...(lowered.length ? { actions: lowered } : {}),
        definitions,
    }
    if (catalogues.length) manifest.translations = catalogueOf(catalogues)
    return manifest
}

/** A route row as the runtime reads it: `layout:` as the definition, a bare `data: name` as `{ref}`. */
function toPlayRoute(r: ReturnType<typeof flattenRoutes>[number]): PlayRoute {
    const entry: PlayRoute = { route: r.absolute }
    if (r.definition) entry.definition = normalizePath(r.definition)
    if (r.viewModel) entry.viewModel = r.viewModel
    if (r.fixedParams) entry.fixedParams = r.fixedParams
    if (r.defaultParams) entry.defaultParams = r.defaultParams
    const extra = (r as { extra?: Record<string, unknown> }).extra ?? {}
    if (extra.state && typeof extra.state === 'object') entry.state = extra.state as Record<string, unknown>
    if (extra.appState && typeof extra.appState === 'object') entry.appState = extra.appState as Record<string, unknown>
    if (typeof r.data === 'string' && r.data) entry.data = { ref: r.data }
    else if (r.data && typeof r.data === 'object') entry.data = r.data
    return entry
}

function parseObject(text: string): Record<string, unknown> | undefined {
    try {
        const parsed = parseSpec(text)
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined
    } catch {
        return undefined
    }
}

/** The mount's files with the edited (maybe unsaved) text of one of them laid over its copy on disk. */
export function withEdited(files: ProjectFile[], path: string | undefined, text: string | undefined): ProjectFile[] {
    if (!path || text === undefined) return files
    const p = normalizePath(path)
    const out = files.map((f) => (normalizePath(f.path) === p ? { ...f, content: text } : f))
    return out.some((f) => normalizePath(f.path) === p) ? out : [...out, { path: p, content: text }]
}

function normalizePath(p: string): string {
    return (p ?? '').replace(/^\/+/, '').replace(/^specs\/ui\//, '')
}

/**
 * Whether the mount's files declare access rules (`access:` on a route / menu item / action,
 * `eyesOnly:` / `readOnlyUnless:` / `disabledUnless:` on a component). Play has no identity to check
 * them against — they are applied on the server — so it shows everything and says so.
 */
export function filesDeclareAccess(files: ProjectFile[]): boolean {
    return (files ?? []).some((f) => /^\s*(-\s*)?(access|eyesOnly|readOnlyUnless|disabledUnless)\s*:|[{,]\s*(access|eyesOnly|readOnlyUnless|disabledUnless)\s*:/m.test(f.content ?? ''))
}
