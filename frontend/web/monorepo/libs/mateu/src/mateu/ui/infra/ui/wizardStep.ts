import { announce } from '@infra/a11y/announcer.ts'

/**
 * A wizard replaces its step under the same URL, so nothing moved the focus: the button pressed
 * (Next) had become the new step's first button, Back, and a second Enter undid the first one.
 */

type Node = { metadata?: { type?: string, text?: unknown, value?: unknown, steps?: { id?: string, title?: string, status?: string }[] }, children?: Node[] }

export interface WizardStep { key: string, text: string }

const progressOf = (node: Node | undefined, depth = 0): WizardStep | undefined => {
    if (!node || depth > 8) return undefined
    const metadata = node.metadata
    if (metadata?.type === 'ProgressBar' && typeof metadata.text === 'string') {
        return { key: metadata.text, text: metadata.text }
    }
    if (metadata?.type === 'ProgressSteps' && metadata.steps?.length) {
        const current = metadata.steps.find(s => s.status === 'current')
        return { key: current?.id ?? 'result', text: current?.title ?? '' }
    }
    for (const child of node.children ?? []) {
        const found = progressOf(child, depth + 1)
        if (found) return found
    }
    return undefined
}

/** The step a wizard shows, or undefined when the component is none (its state keeps no step). */
export const wizardStepOf = (component: unknown, state: Record<string, unknown> | undefined): WizardStep | undefined =>
    state?.position !== undefined || state?.__step !== undefined ? progressOf(component as Node) : undefined

const FIELD = 'input, textarea, select, [role="combobox"], [contenteditable="true"]'

/** The first control in drawing order that can be typed in, crossing shadow roots. */
const firstField = (root: ParentNode): HTMLElement | undefined => {
    for (const el of Array.from(root.children) as HTMLElement[]) {
        if (el.hidden || getComputedStyle(el).display === 'none') continue
        if (el.matches(FIELD) && !(el as HTMLInputElement).disabled && !(el as HTMLInputElement).readOnly
            && (el as HTMLInputElement).type !== 'hidden') return el
        const inside = (el.shadowRoot && firstField(el.shadowRoot)) || firstField(el)
        if (inside) return inside
    }
    return undefined
}

/** Takes the focus to the step's first field — to its title when it has none — and says which step it is. */
export const goToStep = (host: HTMLElement & { renderRoot?: unknown }, step: WizardStep): void => {
    if (step.text) announce(step.text)
    // the fields draw themselves in the renders that follow this one
    requestAnimationFrame(() => requestAnimationFrame(() => {
        const root = (host.renderRoot ?? host) as ParentNode
        const field = firstField(root)
        if (field) return field.focus()
        const title = root.querySelector<HTMLElement>('h1, h2, [role="heading"]')
        if (!title) return
        if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1')
        title.focus()
    }))
}
