import { css, html, LitElement, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import type ActionPanel from '@mateu/shared/apiClients/dtos/componentmetadata/ActionPanel'
import { chromeText } from '@infra/ui/chromeTexts.ts'

/**
 * The INLINE action panel (`ActionPanel` with `inline: true`): a "link cloud" drawn in the body of
 * a record page — "Notes 3 · Payments 12 · Documents…" — instead of behind a trigger. One block
 * per category (a heading and a list of links) laid out in up to `columns` columns, fewer on
 * narrow screens down to one. Populated links (data behind them, or a count) go first and in bold
 * with their count; empty ones are dimmed; `maxPerCategory` cuts a block with "Show more"; with
 * `hideUnpopulatedToggle`, a "Hide empty" toggle (aria-pressed) hides the empty links and the
 * blocks they leave empty. A link dispatches the standard `action-requested` exactly like an item
 * of the overlay panel (the server may answer with a Dialog or a Drawer). All client-side.
 */

export type CloudLink = {
    label: string
    count: number | null
    actionId: string
    parameters: Record<string, unknown>
    populated: boolean
    disabled: boolean
}
export type CloudBlock = { index: number, title: string, links: CloudLink[], hiddenCount: number }

/** The blocks to paint (pure: tested without a DOM). */
export const linkCloudBlocksOf = (
    panel: ActionPanel,
    options: { showAll?: ReadonlySet<number>, hideEmpty?: boolean } = {},
): CloudBlock[] => {
    const max = (panel.maxPerCategory ?? 0) > 0 ? panel.maxPerCategory! : 10
    return (panel.categories ?? []).map((category, index) => {
        let links: CloudLink[] = (category.actions ?? [])
            .map((a, i) => ({ a, i, populated: !!a.populated || (a.count ?? 0) > 0 }))
            .sort((x, y) => (Number(y.populated) - Number(x.populated)) || (x.i - y.i))
            .map(({ a, populated }) => ({
                label: a.label ?? '',
                count: (a.count ?? 0) > 0 ? a.count! : null,
                actionId: a.actionId ?? '',
                parameters: (a.parameters ?? {}) as Record<string, unknown>,
                populated,
                disabled: !!a.disabled,
            }))
        if (options.hideEmpty) links = links.filter((l) => l.populated)
        const shown = options.showAll?.has(index) ? links : links.slice(0, max)
        return { index, title: category.title ?? '', links: shown, hiddenCount: links.length - shown.length }
    }).filter((b) => b.links.length > 0)
}

/** The columns the cloud asks for (at least 1; the server sends 3 by default). */
export const linkCloudColumnsOf = (panel: ActionPanel): number =>
    (panel.columns ?? 0) > 0 ? Math.floor(panel.columns!) : 3

@customElement('mateu-link-cloud')
export class MateuLinkCloud extends LitElement {

    @property({ attribute: false }) panel: ActionPanel | undefined
    @state() hideEmpty = false
    @state() showAll = new Set<number>()

    private pick(e: Event, link: CloudLink) {
        e.preventDefault()
        if (link.disabled || !link.actionId) return
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: link.actionId, parameters: link.parameters },
            bubbles: true,
            composed: true,
        }))
    }

    private link(link: CloudLink) {
        const count = link.count != null
            ? html` <span class="count"><span class="sr">(</span>${link.count}<span class="sr">)</span></span>`
            : nothing
        return link.disabled
            ? html`<a class="link disabled" role="link" aria-disabled="true">${link.label}${count}</a>`
            : html`<a class="link ${link.populated ? 'populated' : 'empty'}" href="#"
                      @click="${(e: Event) => this.pick(e, link)}">${link.label}${count}</a>`
    }

    render() {
        const panel = this.panel
        if (!panel) return nothing
        const heading = (panel.label ?? '').trim()
        const blocks = linkCloudBlocksOf(panel, { showAll: this.showAll, hideEmpty: this.hideEmpty })
        return html`
            <nav aria-label="${heading || chromeText('relatedLinks')}"
                 style="--mateu-link-cloud-columns: ${linkCloudColumnsOf(panel)}">
                ${heading || panel.hideUnpopulatedToggle ? html`
                    <div class="head">
                        ${heading ? html`<h2>${heading}</h2>` : html`<span></span>`}
                        ${panel.hideUnpopulatedToggle ? html`
                            <button class="toggle" type="button" aria-pressed="${this.hideEmpty ? 'true' : 'false'}"
                                    @click="${() => { this.hideEmpty = !this.hideEmpty }}">${chromeText('hideEmpty')}</button>` : nothing}
                    </div>` : nothing}
                <div class="blocks">
                    ${blocks.map((block) => html`
                        <section class="block" aria-labelledby="lc-${block.index}">
                            <h3 id="lc-${block.index}">${block.title}</h3>
                            <ul>
                                ${block.links.map((link) => html`<li>${this.link(link)}</li>`)}
                            </ul>
                            ${block.hiddenCount > 0 ? html`
                                <button class="more" type="button"
                                        @click="${() => { this.showAll = new Set([...this.showAll, block.index]) }}">${chromeText('showMore')} (${block.hiddenCount})</button>` : nothing}
                        </section>`)}
                </div>
            </nav>
        `
    }

    static styles = css`
        :host { display: block; width: 100%; }
        nav { container-type: inline-size; }
        .head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 0.5rem; }
        h2 { margin: 0; font-size: var(--lumo-font-size-l, 1.125rem); }
        h3 {
            margin: 0 0 0.25rem; font-size: var(--lumo-font-size-s, 0.875rem); font-weight: 600;
            color: var(--lumo-secondary-text-color, #555); text-transform: uppercase; letter-spacing: 0.02em;
        }
        .blocks {
            display: grid; gap: 0.75rem 1.5rem;
            /* up to --mateu-link-cloud-columns columns, fewer when a column would be narrower than 11rem */
            grid-template-columns: repeat(auto-fill, minmax(max(11rem, calc((100% - (var(--mateu-link-cloud-columns, 3) - 1) * 1.5rem) / var(--mateu-link-cloud-columns, 3))), 1fr));
        }
        ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.125rem; }
        .link { color: var(--lumo-primary-text-color, #0b6bcb); text-decoration: none; border-radius: 3px; }
        .link[href]:hover { text-decoration: underline; }
        .link:focus-visible, button:focus-visible { outline: 2px solid var(--lumo-primary-color, #0b6bcb); outline-offset: 2px; }
        .link.populated { font-weight: 700; }
        .link.empty { color: var(--lumo-secondary-text-color, #6b6b6b); }
        .link.disabled { color: var(--lumo-disabled-text-color, #999); cursor: default; }
        .count {
            display: inline-block; min-width: 1.25em; padding: 0 0.35em; margin-inline-start: 0.15em;
            border-radius: 999px; font-size: var(--lumo-font-size-xs, 0.8em); font-weight: 600; text-align: center;
            background: var(--lumo-primary-color-10pct, rgba(11,107,203,.1));
        }
        .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
        button { font: inherit; cursor: pointer; }
        .toggle { white-space: nowrap;
            padding: 0.2rem 0.7rem; border-radius: var(--lumo-border-radius-m, 6px); font-size: var(--lumo-font-size-s, 0.875rem);
            border: 1px solid var(--lumo-contrast-30pct, rgba(0,0,0,.3)); background: var(--lumo-base-color, #fff);
            color: var(--lumo-body-text-color, #1a1a1a);
        }
        .toggle[aria-pressed='true'] { background: var(--lumo-primary-color-10pct, rgba(11,107,203,.1)); border-color: var(--lumo-primary-color, #0b6bcb); }
        .more { background: none; border: 0; padding: 0.2rem 0; color: var(--lumo-secondary-text-color, #555); }
    `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-link-cloud': MateuLinkCloud
    }
}
