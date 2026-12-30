import { LitElement, html, css } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { styleMap } from 'lit/directives/style-map.js'
import { ComponentSpec, GROUPS } from '../model/componentSchema'
import { isOffered, newNode } from '../model/placing'
import { SCHEMA } from '../model/schemaCatalog'
import { defaultLook, thumbnailUrl, ThumbnailLook, THUMBNAIL_LOOK_LABELS } from '../model/thumbnails'
import { NO_THUMBNAIL } from '../model/thumbnailSamples'
import type { CanvasRendererId } from '../canvas/canvasRenderer'
import { fieldOfKind, searchComponents, searchFieldKinds } from '../model/paletteSearch'
import type { PageNode } from '../model/pageModel'

/**
 * The component palette (left pane), driven by the generated schema: every component that can be placed
 * on a page (see model/placing.ts for what cannot). A search box finds by name, by the other names people know a component by (table,
 * modal, dropdown…) and by kind of field (see model/paletteSearch.ts); entries are grouped into coarse
 * buckets. Click an entry to add it to the current selection (or the root); drag it onto the canvas
 * to drop it at a precise spot. Emits `palette-add` {node} and `ve-drag-start` {node,clientX,clientY}.
 *
 * Where the project's design system (the canvas's — Vaadin or Redwood, from project.yaml) has a thumbnail
 * of the component — a real screenshot, see model/thumbnails.ts — the entry is a card showing it: you
 * recognise a component by its look long before its name, and hovering it shows it larger. Redwood
 * is pickable although the canvas cannot paint it: the palette is then the only Redwood preview.
 */
@customElement('editor-palette')
export class EditorPalette extends LitElement {
    static styles = css`
        :host { display: block; height: 100%; overflow: auto; background: var(--ve-surface, #f7f8fa); border-right: 1px solid var(--ve-border, #e3e5e8); }
        .title { padding: 0.6rem 0.75rem 0.4rem; font: 600 12px var(--ve-font, system-ui); color: var(--ve-text, #374151); border-bottom: 1px solid var(--ve-border, #e3e5e8); }
        .search { position: sticky; top: 0; background: var(--ve-surface, #f7f8fa); padding: 0.5rem; border-bottom: 1px solid var(--ve-border, #e3e5e8); z-index: 1; }
        .search input { width: 100%; padding: 0.35rem 0.5rem; font: 13px var(--ve-font, system-ui); border: 1px solid var(--ve-input-border, #d7dade);
                        border-radius: 6px; box-sizing: border-box; }
        h3 { margin: 0.6rem 0.75rem 0.15rem; font: 600 11px var(--ve-font, system-ui); text-transform: uppercase; letter-spacing: .04em; color: var(--ve-secondary, #6b7280); }
        button { display: block; width: calc(100% - 1rem); margin: 0.2rem 0.5rem; padding: 0.35rem 0.6rem; text-align: left;
                 font: 13px var(--ve-font, system-ui); background: var(--ve-base, #fff); color: inherit; border: 1px solid var(--ve-input-border, #d7dade); border-radius: 6px; cursor: pointer; }
        button:hover { background: var(--ve-primary-10, #eef4ff); border-color: var(--ve-primary, #b7ccf7); }
        .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr)); gap: 0.35rem; padding: 0.2rem 0.5rem; }
        .cards button.card { width: auto; margin: 0; padding: 0.3rem; display: flex; flex-direction: column; gap: 0.25rem; align-items: stretch; }
        .card .pic { height: 3.5rem; display: flex; align-items: center; justify-content: center; background: var(--ve-thumb-bg);
                     border-radius: 4px; overflow: hidden; }
        .card .pic img { max-width: 100%; max-height: 100%; object-fit: contain; }
        .card .name { font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .peek { position: fixed; z-index: 1000; pointer-events: none; background: var(--ve-base); border: 1px solid var(--ve-border, #e3e5e8);
                border-radius: 8px; box-shadow: var(--ve-shadow-popup); padding: 0.4rem; max-width: 26rem; }
        .peek img { background: var(--ve-thumb-bg); }
        .peek img { display: block; max-width: 25rem; max-height: 18rem; }
        .peek .name { font: 600 12px var(--ve-font, system-ui); color: var(--ve-text); margin-bottom: 0.3rem; }
        .title { display: flex; align-items: center; gap: 0.5rem; }
        .title .names-only { margin-left: auto; display: inline-flex; align-items: center; gap: 0.25rem;
                             font: 400 11px var(--ve-font, system-ui); color: var(--ve-secondary, #6b7280); cursor: pointer; }
        button.absent { color: var(--ve-tertiary, #9ca3af); border-style: dashed; }
        .of { color: var(--ve-tertiary, #9ca3af); font-size: var(--ve-font-size-small, 11px); }
        .none { padding: 0.75rem; font: 12px var(--ve-font, system-ui); color: var(--ve-tertiary, #9ca3af); }
    `

    /** The canvas renderer: the look the cards start with until the user picks one. */
    @property() renderer: CanvasRendererId = 'vaadin'
    /** Names only (persisted per browser) instead of the pictures of the project's design system. */
    @state() private namesOnly = loadNamesOnly()
    @state() private query = ''
    /** The entry being hovered, shown larger beside the palette. */
    @state() private peek?: { name: string; url: string; top: number; left: number }

    render() {
        const all = [...SCHEMA.components.values()].filter((c) => isOffered(c.name))
        const matches = searchComponents(all, this.query)
        const field = SCHEMA.components.get('FormField')
        const kinds = field ? searchFieldKinds(this.query) : []

        const look: ThumbnailLook | 'none' = this.namesOnly ? 'none' : defaultLook(this.renderer)
        const urlOf = (type: string) => (look === 'none' ? undefined : thumbnailUrl(look, type))
        return html`
            <div class="title">Components
                <label class="names-only" title=${`The cards picture the project's design system (${this.renderer === 'neutral' ? 'none' : THUMBNAIL_LOOK_LABELS[this.renderer]}); tick to list names only`}>
                    <input type="checkbox" .checked=${this.namesOnly} @change=${this.onNamesOnly} /> Names only
                </label>
            </div>
            <div class="search">
                <input placeholder="Search ${all.length} components…" aria-label="Search components" .value=${this.query}
                    @input=${(e: Event) => (this.query = (e.target as HTMLInputElement).value)} />
            </div>
            ${field && kinds.length ? html`
                <h3>Fields</h3>
                ${kinds.map((k) => html`<button title=${`A FormField set to ${Object.values(k.props).join(', ')}`}
                    @click=${() => this.addNode(fieldOfKind(field, k))}
                    @mousedown=${(e: MouseEvent) => this.dragNode(e, fieldOfKind(field, k))}>${k.label} <span class="of">FormField</span></button>`)}` : ''}
            ${GROUPS.map((g) => {
                const items = matches.filter((c) => c.group === g).sort((a, b) => a.name.localeCompare(b.name))
                if (!items.length) return ''
                const pictured = items.filter((c) => urlOf(c.name))
                const plain = items.filter((c) => !urlOf(c.name))
                return html`
                    <h3>${g}</h3>
                    ${pictured.length ? html`<div class="cards">${pictured.map((item) => this.card(item, urlOf(item.name)!))}</div>` : ''}
                    ${plain.map((item) => html`
                        <button
                            class=${this.absent(look, item.name) ? 'absent' : ''}
                            title=${this.absent(look, item.name)
                                ? `${item.name} — no Redwood picture: the Redwood renderer most likely does not paint it`
                                : item.name}
                            @click=${() => this.add(item)}
                            @mousedown=${(e: MouseEvent) => this.onPointerDown(e, item)}
                        >${item.name}</button>
                    `)}`
            })}
            ${matches.length === 0 && kinds.length === 0 ? html`<div class="none">No component matches “${this.query}”.</div>` : ''}
            ${this.peek ? html`<div class="peek" style=${styleMap({ top: this.peek.top + 'px', left: this.peek.left + 'px' })}>
                <div class="name">${this.peek.name}</div><img src=${this.peek.url} alt="">
            </div>` : ''}
        `
    }

    /** In the Redwood look, a component with no picture (and no reason to have none) is likely not painted there. */
    private absent(look: ThumbnailLook | 'none', type: string): boolean {
        return look === 'redwood' && !thumbnailUrl('redwood', type) && !(type in NO_THUMBNAIL)
    }

    private onNamesOnly = (e: Event) => {
        this.namesOnly = (e.target as HTMLInputElement).checked
        try { localStorage.setItem(NAMES_ONLY_KEY, this.namesOnly ? 'true' : 'false') } catch { /* private mode */ }
    }

    private card(item: ComponentSpec, url: string) {
        return html`
            <button class="card" title=${item.name}
                @click=${() => this.add(item)}
                @mousedown=${(e: MouseEvent) => { this.peek = undefined; this.onPointerDown(e, item) }}
                @mouseenter=${(e: MouseEvent) => this.showPeek(e, item.name, url)}
                @mouseleave=${() => (this.peek = undefined)}>
                <span class="pic"><img src=${url} alt="" loading="lazy"></span>
                <span class="name">${item.name}</span>
            </button>`
    }

    /** Show the hovered thumbnail larger, to the right of the palette, kept inside the viewport. */
    private showPeek(e: MouseEvent, name: string, url: string) {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
        const host = this.getBoundingClientRect()
        this.peek = { name, url, left: host.right + 8, top: Math.max(8, Math.min(r.top, window.innerHeight - 320)) }
    }

    private add(item: ComponentSpec) { this.addNode(newNode(item)) }

    private addNode(node: PageNode) {
        this.dispatchEvent(new CustomEvent('palette-add', { detail: { node }, bubbles: true, composed: true }))
    }

    /**
     * Start a pointer-based drag of a NEW node. mousedown/mousemove/mouseup (handled by the canvas)
     * rather than the HTML5 DnD API, because native DnD is unreliable inside JCEF/CEF and the VSCode
     * webview; pointer events behave identically across the browser and both IDE hosts. A plain click
     * (no drag) still adds via `@click`.
     */
    private onPointerDown(e: MouseEvent, item: ComponentSpec) { this.dragNode(e, newNode(item)) }

    private dragNode(e: MouseEvent, node: PageNode) {
        e.preventDefault() // avoid text selection / focus steal while dragging
        this.dispatchEvent(new CustomEvent('ve-drag-start', {
            detail: { node, clientX: e.clientX, clientY: e.clientY },
            bubbles: true, composed: true,
        }))
    }
}

declare global {
    interface HTMLElementTagNameMap { 'editor-palette': EditorPalette }
}

const NAMES_ONLY_KEY = 'mateu-visual-editor-palette-names-only'

function loadNamesOnly(): boolean {
    try {
        // the old per-browser look choice: only its "names only" survives (the pictures always follow the project)
        return localStorage.getItem(NAMES_ONLY_KEY) === 'true' || localStorage.getItem('mateu-visual-editor-palette-look') === 'none'
    } catch {
        return false
    }
}
