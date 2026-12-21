/**
 * What a tab's badge says and in which tone (`Tab.badge`, `Tab.tone`): in warning and danger a
 * warning sign goes before the count, or stands alone, so the tone is never told by colour only.
 * Pinned by conformance/client/tab-badge.json.
 */
export type HeaderTone = 'info' | 'success' | 'warning' | 'danger'

/** A tone of the wire (a key figure's, a tab's); undefined for none or an unknown one. */
export const headerToneOf = (tone: unknown): HeaderTone | undefined =>
    (tone === 'info' || tone === 'success' || tone === 'warning' || tone === 'danger' ? tone : undefined)

export const tabBadgeOf = (tab: { badge?: unknown, tone?: unknown }): { text: string, tone?: HeaderTone } => {
    const tone = headerToneOf(tab.tone)
    const count = tab.badge === null || tab.badge === undefined ? '' : String(tab.badge)
    const sign = tone === 'warning' || tone === 'danger' ? '⚠' : ''
    return { text: [sign, count].filter(Boolean).join(' '), tone }
}
