/**
 * A form section whose fields are all hidden by rules is not drawn: its title, alone on the page,
 * announced something that is not there.
 */
import type ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent"

type Node = { id?: string, metadata?: Record<string, unknown> & { type?: string }, children?: Node[] }

const CONTAINERS = new Set(['VerticalLayout', 'HorizontalLayout', 'FormLayout', 'FormRow', 'FormSection', 'FormSubSection'])

/** How many things under `nodes` a rule hid, or null as soon as one of them shows. */
const hiddenUnder = (nodes: Node[], data: Record<string, unknown>): number | null => {
    let hidden = 0
    for (const [index, node] of nodes.entries()) {
        if (node.id && data[node.id + '.hidden'] === true) {
            hidden++
            continue
        }
        const type = node.metadata?.type
        // the section's heading comes first, before what it heads
        if (type === 'Text' && index === 0 && nodes.length > 1) continue
        if (!type || !CONTAINERS.has(type)) return null
        const inside = hiddenUnder(node.children ?? [], data)
        if (inside === null) return null
        hidden += inside
    }
    return hidden
}

export const isSectionEmptied = (component: ClientSideComponent, data: unknown): boolean => {
    const section = component as unknown as Node
    const type = section.metadata?.type
    if (type !== 'Card' && type !== 'FormSection' && type !== 'FormSubSection') return false
    const content = section.metadata?.content as Node | undefined
    const inside = [...(content ? [content] : []), ...(section.children ?? [])]
    return (hiddenUnder(inside, (data ?? {}) as Record<string, unknown>) ?? 0) > 0
}
