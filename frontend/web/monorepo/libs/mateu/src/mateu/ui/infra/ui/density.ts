/**
 * App-wide density (wave 1 §1; corpus conformance/client/density.json — this module is its
 * reference): `AppDto.density` ("compact" or absent) and `AppDto.densityToggle` (the user's
 * "Compact view" switch beside the theme toggle). The density applied = the user's stored choice
 * (localStorage['mateu-density'], shared by every web renderer) when the app offers the switch,
 * else the app's. Without the switch a stored value is ignored (it may come from another app on the
 * same origin). `compact` puts `data-mateu-density="compact"` on the document root and each design
 * system maps it to its own density tokens.
 *
 * Pure but for {@link applyDensity}, which writes the root attribute.
 */
export type Density = 'default' | 'compact'

/** The localStorage key of the user's choice ('compact' | 'default'). */
export const DENSITY_STORAGE_KEY = 'mateu-density'
/** The root attribute every web design system maps to its density. */
export const DENSITY_ATTRIBUTE = 'data-mateu-density'

/** 'compact' / 'default', else undefined (an unknown value is no choice). */
export function densityOf(value: unknown): Density | undefined {
    return value === 'compact' || value === 'default' ? value : undefined
}

/** The density to apply. */
export function effectiveDensity(appDensity: unknown, densityToggle: unknown, stored: unknown): Density {
    if (densityToggle === true) {
        const choice = densityOf(stored)
        if (choice) return choice
    }
    // dense (experimental, Redwood only for now) is drawn compact here
    return appDensity === 'compact' || appDensity === 'dense' ? 'compact' : 'default'
}

/** What flipping the switch stores: the opposite of what is applied. */
export function afterDensityToggle(appDensity: unknown, stored: unknown): Density {
    return effectiveDensity(appDensity, true, stored) === 'compact' ? 'default' : 'compact'
}

/** The event the document hears when the applied density changes (grids re-pick their row theme). */
export const DENSITY_CHANGED_EVENT = 'mateu-density-changed'

/**
 * Puts (compact) or removes (default) the root attribute; no-op without a document. A change is
 * announced on the document ({@link DENSITY_CHANGED_EVENT}) for what reads it at render time.
 */
export function applyDensity(density: Density, root: Element | undefined = globalThis.document?.documentElement): void {
    if (!root) return
    const before = root.getAttribute(DENSITY_ATTRIBUTE) === 'compact'
    if (density === 'compact') {
        if (!before) root.setAttribute(DENSITY_ATTRIBUTE, 'compact')
    } else if (root.hasAttribute(DENSITY_ATTRIBUTE)) {
        root.removeAttribute(DENSITY_ATTRIBUTE)
    }
    if (before !== (density === 'compact')) {
        root.ownerDocument?.dispatchEvent?.(new CustomEvent(DENSITY_CHANGED_EVENT, { detail: { density } }))
    }
}

/** True when the page is drawn in the compact density (the root attribute). */
export const isAppCompact = (root: Element | undefined = globalThis.document?.documentElement): boolean =>
    root?.getAttribute(DENSITY_ATTRIBUTE) === 'compact'
