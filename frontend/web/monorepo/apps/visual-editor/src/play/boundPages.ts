import { mateuApiClient } from '@infra/http/AxiosMateuApiClient.ts'
import { expandDefinition } from '@infra/expander/expandDefinition.ts'
import type { PlayManifest } from '../model/playManifest'

type Json = Record<string, any>
interface BoundPage { route: string; definition: unknown; data?: unknown }

/**
 * Takes out of the manifest the screens that have both a page and a view model, so that the running
 * app is asked for them, and answers what is needed to draw them as edited.
 */
export function takeBoundPages(manifest: PlayManifest): BoundPage[] {
    const bound: BoundPage[] = []
    for (const r of manifest.routes.routes) {
        const definition = r.viewModel && r.definition ? manifest.definitions[r.definition] : undefined
        if (!definition) continue
        bound.push({ route: r.route ?? '', definition, data: r.data })
        delete r.definition
    }
    return bound
}

const segments = (route: string) => route.split(/[?#]/)[0].split('/').filter(Boolean)
const paramCount = (route: string) => segments(route).filter((s) => s.startsWith(':')).length

/** The bound page a path opens: the most specific one, as the server's route table picks it. */
export function boundPageAt(pages: BoundPage[], path: string): BoundPage | undefined {
    const at = segments(path)
    return pages
        .filter((p) => { const s = segments(p.route); return s.length === at.length && s.every((x, i) => x.startsWith(':') || x === at[i]) })
        .sort((a, b) => paramCount(a.route) - paramCount(b.route))[0]
}

const byKey = (mine: Json[] = [], theirs: Json[] = [], key: (x: Json) => string) => {
    const known = new Set(mine.map(key))
    return [...mine, ...theirs.filter((x) => !known.has(key(x)))]
}

/** The app's answer (its class, its data, its actions) drawn with the page as it is being edited. */
export function drawnAsEdited(answer: Json, page: BoundPage, path: string): Json {
    const fragment = answer?.fragments?.[0]
    const served = fragment?.component
    if (!served?.serverSideType || !Array.isArray(served.children)) return answer
    const edited = expandDefinition(page.definition as never, page.route, undefined, { data: page.data as never, path }).fragments?.[0]?.component as Json | undefined
    if (!edited) return answer
    const wrapped = Array.isArray(edited.actions) // the page declares actions or triggers of its own
    const component = {
        ...served,
        children: wrapped ? edited.children : [edited],
        actions: byKey(wrapped ? edited.actions : [], served.actions, (a) => a.id),
        triggers: byKey(wrapped ? edited.triggers : [], served.triggers, (t) => JSON.stringify(t)),
    }
    return { ...answer, fragments: [{ ...fragment, component }, ...answer.fragments.slice(1)] }
}

/** Draws every load of a bound page as edited, until the returned function is called. */
export function playBoundPages(pages: () => BoundPage[]): () => void {
    const client = mateuApiClient as unknown as { runAction: (...args: any[]) => Promise<any> }
    const own = Object.prototype.hasOwnProperty.call(client, 'runAction') ? client.runAction : undefined
    const run = client.runAction
    client.runAction = async function (...args: any[]) {
        const answer = await run.apply(client, args)
        const [, route, , actionId] = args as string[]
        const page = actionId === '' ? boundPageAt(pages(), route ?? '') : undefined
        return page ? drawnAsEdited(answer, page, segments(route).join('/')) : answer
    }
    return () => { if (own) client.runAction = own; else delete (client as Partial<typeof client>).runAction }
}
