import { html, nothing, ReactiveElement, TemplateResult } from 'lit'
import type Component from '@mateu/shared/apiClients/dtos/Component'
import { chromeTextf } from '@infra/ui/chromeTexts.ts'

/**
 * One bad node of a wire tree must never take the screen down (conformance matrix, wire fuzzing):
 * a `null` child, `children` that are not a list, a member of the wrong type, a chart with options
 * Chart.js refuses… The renderer draws the siblings, and in place of the bad node a small readable
 * error ("Cannot display Card"); nothing is thrown uncaught.
 *
 * - Child iteration is made safe HERE, once: {@link childrenOf} / {@link saneNode} (every node on its
 *   way through renderComponent) and {@link saneTree} (a whole fragment, when it arrives), so the
 *   per-type renderers and the elements can keep reading `component.children` as a list of nodes.
 * - renderComponent catches what a renderer throws while building its template ({@link renderFailure}).
 * - {@link installRenderErrorBoundary}: what a mateu-* element throws in its own update cycle (render,
 *   updated) is caught the same way — Lit has no error boundary, and the error surfaced as an
 *   unhandled rejection with the element left blank.
 */

/** A wire node: an object (not null, not a list, not a string). */
export const isNode = (value: unknown): value is Component =>
    !!value && typeof value === 'object' && !Array.isArray(value)

/** A node's children as a renderer may iterate them: always a list, and only of nodes. */
export const childrenOf = (component: unknown): Component[] => {
    const children = isNode(component) ? (component as { children?: unknown }).children : undefined
    return Array.isArray(children) ? children.filter(isNode) : []
}

const saneChildren = (component: Component): boolean => {
    const children = (component as { children?: unknown }).children
    return children === undefined || (Array.isArray(children) && children.every(isNode))
}

/**
 * Makes a node's OWN children safe to iterate (in place — the same object, so renderers keyed by its
 * identity keep working; a well-formed node is left untouched). Returns the node.
 */
export const saneNode = <T>(component: T): T => {
    if (isNode(component) && !saneChildren(component)) {
        (component as { children?: unknown }).children = childrenOf(component)
    }
    // A client-side node that lost its `type` on the way: the rows of a VirtualList travel in a
    // data page (a list of anything), where the Java server writes them without the discriminator.
    // Read as server-side, a row's HorizontalLayout was drawn as a bare stack of its children
    // (texts one under the other, the badge stretched across the row).
    if (isNode(component)) {
        const node = component as { type?: unknown, metadata?: unknown }
        if (node.type === undefined && isNode(node.metadata) && typeof (node.metadata as { type?: unknown }).type === 'string') {
            node.type = 'ClientSide'
        }
    }
    return component
}

/** {@link saneNode} over a whole tree (iterative: a 120-level tree is fine). Returns the root. */
export const saneTree = <T>(root: T): T => {
    const seen = new Set<object>()
    const stack: unknown[] = [root]
    while (stack.length) {
        const node = stack.pop()
        if (!isNode(node) || seen.has(node)) continue
        seen.add(node)
        saneNode(node)
        const children = (node as { children?: Component[] }).children
        if (children) stack.push(...children)
    }
    return root
}

/** The name a failure shows: the node's type, short (the type may be anything on a bad wire). */
const typeName = (type: unknown): string => {
    const name = typeof type === 'string' && type.trim() ? type.trim() : 'component'
    return name.length > 40 ? name.slice(0, 40) + '…' : name
}

/** The type of a wire node, for {@link renderFailure}. */
export const nodeTypeOf = (component: unknown): string | undefined => {
    if (!isNode(component)) return undefined
    const metadata = (component as { metadata?: unknown }).metadata
    const type = isNode(metadata) ? (metadata as { type?: unknown }).type : undefined
    return typeof type === 'string' ? type : undefined
}

export const reportRenderFailure = (what: string, error: unknown) => {
    console.error(`Mateu could not display ${what}:`, error) // i18n-ok: a developer diagnostic
}

/** What is drawn in place of a node that could not be drawn. */
export const renderFailure = (type: unknown, slot?: string): TemplateResult => html`<div
        class="mateu-render-error" data-mateu-render-error slot="${slot ?? nothing}"
        style="display: inline-block; padding: .25rem .5rem; border: 1px dashed var(--lumo-error-color-50pct, rgba(231, 24, 24, .5)); border-radius: var(--lumo-border-radius-s, 4px); color: var(--lumo-error-text-color, #c00); font-size: var(--lumo-font-size-s, .875rem);"
    >${chromeTextf('cannotDisplay', { type: typeName(type) })}</div>`

type Failing = ReactiveElement & { render?: () => unknown, __mateuFailing?: boolean, __mateuFailures?: number }

const BOUNDARY = Symbol.for('mateu.renderErrorBoundary')

/**
 * Catches what a mateu-* element throws in its update cycle and draws {@link renderFailure} in it
 * instead (once: an element whose failure display fails again only logs, never loops). Its next
 * successful update clears the failure. Elements of other libraries (vaadin-*) are left alone.
 * Idempotent.
 */
export const installRenderErrorBoundary = () => {
    const proto = ReactiveElement.prototype as unknown as Record<symbol | string, unknown>
    if (proto[BOUNDARY]) return
    proto[BOUNDARY] = true
    const performUpdate = proto.performUpdate as (this: ReactiveElement) => void
    proto.performUpdate = function (this: Failing) {
        try {
            performUpdate.call(this)
            this.__mateuFailing = false
        } catch (error) {
            if (!this.localName?.startsWith('mateu-')) throw error
            reportRenderFailure(`<${this.localName}>`, error)
            // an element that keeps failing (its failure display too, or an update loop) only logs
            this.__mateuFailures = (this.__mateuFailures ?? 0) + 1
            if (this.__mateuFailing || this.__mateuFailures > 3 || typeof this.render !== 'function'
                || Object.prototype.hasOwnProperty.call(this, 'render')) return
            this.__mateuFailing = true
            const tag = this.localName
            // one render of the failure, then the element's own render again
            this.render = function (this: Failing) {
                delete this.render
                return renderFailure(tag)
            }
            this.requestUpdate()
        }
    }
}
