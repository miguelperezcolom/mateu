import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import EmptyState from "@mateu/shared/apiClients/dtos/componentmetadata/EmptyState";
import Skeleton from "@mateu/shared/apiClients/dtos/componentmetadata/Skeleton";
import { html, nothing, TemplateResult } from "lit";
import "@infra/ui/mateu-skeleton.ts";
import { componentRenderer } from "@infra/ui/renderers/ComponentRenderer.ts";
import { icon as renderIcon } from "@infra/ui/renderers/neutralIcon.ts";
import { chromeText } from '@infra/ui/chromeTexts.ts'

/** The glyph of an empty listing when the page names none: an icon of the design system, not an emoji. */
const DEFAULT_EMPTY_ICON = 'vaadin:ban'

/**
 * An icon name ('vaadin:ban', 'lumo:search') goes through the icon port, so each design system draws
 * its own; anything else (an emoji a page chose) is shown as text. A renderer with no icon hook would
 * draw the port's empty placeholder, so the default falls back to a glyph there.
 */
const emptyIcon = (icon?: string): TemplateResult => {
    const name = icon ?? DEFAULT_EMPTY_ICON
    if (name.includes(':')) {
        if (componentRenderer.get()?.renderIcon) {
            return renderIcon(name, 'width: 1.8rem; height: 1.8rem;')
        }
        return html`${icon ? nothing : '🗂'}`
    }
    return html`${name}`
}

const requestAction = (event: Event, actionId?: string) => {
    if (!actionId) {
        return
    }
    event.target?.dispatchEvent(new CustomEvent('action-requested', {
        detail: { actionId },
        bubbles: true,
        composed: true
    }))
}

/**
 * Shared empty-state block: used by the EmptyState component renderer and by grids/listings
 * when they have no rows.
 */
export const emptyStateTemplate = (message?: string, icon?: string, title?: string, description?: string, actionId?: string, actionLabel?: string): TemplateResult => {
    // a title says it all on its own: the stock text under it may not be true
    const text = description ?? message ?? (title ? undefined : chromeText('nothingHere'))
    return html`
        <div class="mateu-empty-state"
             style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .35rem; padding: var(--lumo-space-l, 1.5rem); text-align: center; color: var(--lumo-secondary-text-color, #666);">
            <span style="font-size: 1.8rem; line-height: 1; opacity: .6;">${emptyIcon(icon)}</span>
            ${title?html`<span style="font-weight: 600; color: var(--lumo-body-text-color, #333);">${title}</span>`:nothing}
            ${text?html`<span style="font-size: var(--lumo-font-size-s, .875rem);">${text}</span>`:nothing}
            ${actionId && actionLabel?html`
                <button style="margin-top: .25rem; font: inherit; font-weight: 500; cursor: pointer; padding: .4rem .9rem; border: none; border-radius: var(--lumo-border-radius-m, 6px); background: transparent; color: var(--lumo-primary-text-color, #3b5bdb);"
                        @click="${(e: Event) => requestAction(e, actionId)}">${actionLabel}</button>
            `:nothing}
        </div>
    `
}

/**
 * A listing narrowed by a search or filters that has no rows: what is missing is a match, not data,
 * so it says so (the listing's own message still wins) and offers the way out.
 */
export const noMatchesTemplate = (message: string | undefined, clear: () => void): TemplateResult => html`
    <div class="mateu-no-matches">
        ${emptyStateTemplate(message ?? chromeText('nothingMatches'), 'vaadin:search')}
        <button type="button" class="mateu-clear-conditions"
                style="display: block; margin: calc(-1 * var(--lumo-space-m, 1rem)) auto var(--lumo-space-l, 1.5rem); font: inherit; font-weight: 500; cursor: pointer; padding: .4rem .9rem; border: none; border-radius: var(--lumo-border-radius-m, 6px); background: transparent; color: var(--lumo-primary-text-color, #3b5bdb);"
                @click="${clear}">${chromeText('clearSearchAndFilters')}</button>
    </div>
`

export const renderEmptyState = (component: ClientSideComponent) => {
    const metadata = component.metadata as EmptyState
    return html`
        <div style="${component.style??nothing}" class="${component.cssClasses??nothing}" slot="${component.slot??nothing}">
            ${emptyStateTemplate(undefined, metadata.icon, metadata.title, metadata.description, metadata.actionId, metadata.actionLabel)}
        </div>
    `
}

export const renderSkeleton = (component: ClientSideComponent) => {
    const metadata = component.metadata as Skeleton
    return html`
        <mateu-skeleton
                variant="${metadata.variant ?? 'text'}"
                count="${metadata.count && metadata.count > 0 ? metadata.count : 3}"
                style="${component.style??nothing}"
                class="${component.cssClasses??nothing}"
                slot="${component.slot??nothing}"
        ></mateu-skeleton>
    `
}
