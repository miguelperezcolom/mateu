/**
 * The one hook a platform plugs into every call of a NAMED REST source (a catalogue `ref`), on both
 * legs: the browser's direct fetch (`fetchExternalJson`) and the server's proxied `__restfetch__`
 * (mateu-table-crud rows, mateu-component REST actions). Offline sync uses it to answer the calls of
 * a YAML page from the device's copy of a dataset (design/offline/protocol.md §7); nothing is
 * registered by default, so an app without one behaves exactly as before.
 *
 * Portable (React Native's `src/core/restFetch.ts` calls the same `interceptRestSource`): no imports.
 */

/** One call of a catalogue source, as the interceptor sees it. */
export interface RestSourceCall {
    /** the catalogue name the surface declared */
    ref: string
    /** GET, POST, PUT, DELETE… (upper case) */
    method: string
    /** the resolved url (informative; empty on the proxied leg) */
    url?: string
    /** the state the templates are resolved with (the row merged in for a bulk call) */
    state: Record<string, unknown>
    /** where the answer's items are (the source's itemsPath) */
    itemsPath?: string
    /** where the answer's total is (the entry's totalPath), when the endpoint pages */
    totalPath?: string | null
    /** whether the call goes through the server (`__restfetch__`) */
    proxied: boolean
    /** the source's templates: the `${state.x}` names they read say what the call sends */
    template?: { url?: string; body?: string }
}

/** Decides a call: `online()` makes it as it would have been made. */
export type RestSourceInterceptor = (call: RestSourceCall, online: () => Promise<unknown>) => Promise<unknown>

let interceptor: RestSourceInterceptor | null = null

/** Registers (or, with null, removes) the interceptor of every catalogue source call. */
export function registerRestSourceInterceptor(fn: RestSourceInterceptor | null): void {
    interceptor = fn
}

/** Whether one is registered (the proxied legs take their promise form only then). */
export function hasRestSourceInterceptor(): boolean {
    return interceptor !== null
}

/** The call through the registered interceptor, or simply `online()` when there is none. */
export function interceptRestSource(call: RestSourceCall, online: () => Promise<unknown>): Promise<unknown> {
    return interceptor ? interceptor(call, online) : online()
}
