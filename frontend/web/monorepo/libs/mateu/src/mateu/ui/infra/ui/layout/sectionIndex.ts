/**
 * Which section cards the page's sticky index (@Toc) lists, and whether the AUTO rule (no @Toc
 * declared) shows it. Pure DOM reading, shared by mateu-page and tested on its own.
 *
 * A section that sits BESIDE another one — a @Zones column (a multi-column ResponsiveGrid with a
 * stackBelow, no named areas), or a horizontal layout (@FoldedLayout) — is never indexed: the index
 * is for sections stacked down the page, and a zone column is read across, not scrolled to. Since
 * coherence-plan #9 the zone row is a ResponsiveGrid, not a vaadin-horizontal-layout, so the old
 * test missed it and a four-zone record page grew an index nobody asked for (3.0.19 field report).
 * A named-areas grid (an @Aside page's "main aside") is a page frame, not a row of sections.
 */

const ZONE_ROW = '.mateu-responsive-grid-container > .mateu-responsive-grid:not([style*="grid-template-areas"])'

/** Whether the card is one of several sections laid out side by side. */
export function sitsBesideAnother(card: Element): boolean {
    if (card.closest('vaadin-horizontal-layout')) return true
    const row = card.closest(ZONE_ROW)
    return !!row && row.children.length > 1
}

/** The cards the index lists: the stacked ones. */
export function indexableSections<T extends Element>(cards: T[]): T[] {
    return cards.filter(card => !sitsBesideAnother(card))
}

/**
 * Whether the index shows: @Toc(true) / @Toc(false) decide; with none declared, more than four
 * titled stacked sections and none of the page's sections side by side.
 */
export function showsSectionIndex(declared: boolean | undefined | null, allCards: Element[], titledStacked: number): boolean {
    if (titledStacked === 0) return false
    if (declared === true) return true
    if (declared === false) return false
    return titledStacked > 4 && allCards.every(card => !sitsBesideAnother(card))
}
