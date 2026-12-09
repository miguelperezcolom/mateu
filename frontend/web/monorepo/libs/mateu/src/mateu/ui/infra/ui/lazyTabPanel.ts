import { html, type TemplateResult } from 'lit'
import { tabScopeSnapshot, withinTabScope } from './tabIds'
import { tabKeyScopeSnapshot, withinTabKeyScope } from './tabRoutes'
import './mateu-when-visible.ts'

/**
 * A tab declared `@Tab(load = ON_OPEN)` (wire `Tab.lazy`) draws its panel only once it has been
 * shown, and keeps it after: the content goes in a mateu-when-visible, which renders it the first
 * time the (until then hidden) panel becomes visible. The panel is rendered later, outside the
 * strip's synchronous render, so the tab nesting scopes (ids, route keys) are captured now and
 * restored then — or a strip nested in the lazy panel would take ids and keys of the top level.
 */
export const lazyTabPanel = (lazy: boolean | undefined, render: () => unknown): unknown => {
    if (!lazy) return render()
    const ids = tabScopeSnapshot()
    const keys = tabKeyScopeSnapshot()
    const content = () => withinTabScope(ids, () => withinTabKeyScope(keys, render)) as TemplateResult
    return html`<mateu-when-visible style="display: block; width: 100%;" .content="${content}"></mateu-when-visible>`
}
