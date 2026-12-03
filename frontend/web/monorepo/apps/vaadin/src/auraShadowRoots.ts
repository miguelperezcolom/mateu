/**
 * Gives every Mateu element's shadow root the Aura sheets (Aura's rules in their shadow form,
 * auraScopes.ts, and aura-shadow.css), so the
 * Vaadin components Mateu draws inside them are styled like the ones on the page.
 *
 * Done once, where every Lit element makes its shadow root (ReactiveElement.createRenderRoot), rather
 * than in each of Mateu's ~150 elements: a new element can not forget it. The sheets go FIRST, so an
 * element's own styles still win a tie. Vaadin's own components are left alone: Aura is written to
 * reach them from the tree they are used in, and their insides are Vaadin's business.
 */
import { ReactiveElement } from 'lit'

/** Whether an element's shadow root gets the page's theme: everything but Vaadin's own components. */
export const takesThePageTheme = (localName: string): boolean => !localName.startsWith('vaadin-')

interface RenderRootFactory {
    createRenderRoot(this: HTMLElement): HTMLElement | DocumentFragment
}

export function adoptIntoShadowRoots(
    sheets: CSSStyleSheet[],
    proto: RenderRootFactory = ReactiveElement.prototype as unknown as RenderRootFactory,
): void {
    const original = proto.createRenderRoot
    proto.createRenderRoot = function (this: HTMLElement) {
        const root = original.call(this)
        if (root !== this && takesThePageTheme(this.localName) && 'adoptedStyleSheets' in root) {
            const shadow = root as ShadowRoot
            shadow.adoptedStyleSheets = [...sheets, ...shadow.adoptedStyleSheets]
        }
        return root
    }
}
