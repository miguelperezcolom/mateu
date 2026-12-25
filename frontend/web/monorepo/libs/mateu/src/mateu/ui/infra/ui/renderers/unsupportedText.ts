/** The placeholder's text: a wire type name is clamped (it is not ours to size the page by). */
export const unsupportedText = (type: string, renderer: string): string => {
    const clamp = (s: string) => (s.length > 80 ? s.slice(0, 80) + '…' : s)
    return `⚠ Component “${clamp(type)}” is not supported by the “${clamp(renderer)}” renderer yet.`
}

/** Who draws a custom component: the renderers an application registers. */
export const CUSTOM_COMPONENT_REGISTRY = 'custom-component-registry'

/** The type a custom component is named by in the notice, on every web renderer. */
export const customComponentType = (name: string): string => `CustomComponent:${name}`
