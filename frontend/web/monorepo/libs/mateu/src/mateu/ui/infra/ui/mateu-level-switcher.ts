import { css, html, LitElement, nothing, PropertyValues } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { chromeText, chromeTextf } from './chromeTexts.ts'
import { collectionOfRecord, linkRecord, pageLoaderOf } from './collectionMemory.ts'
import { recentsOf } from './levelRecents.ts'
import { levelKeyOf, siblingsOf, SwitchLevel, SwitcherEntry, switcherEntries, switcherHasChoices, switchTarget, SwitcherOption } from './levelSwitcher.ts'
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts'

/**
 * The switcher on a record crumb of the trail (navigation in depth §7, GitHub's `owner / repo ▾`):
 * a small button after the crumb opening the other records of that level — the server's siblings,
 * the rows of the collection the record was opened from, the recent ones — with a box that filters
 * them and asks that collection's own search. Picking one goes to levelSwitcher.switchTarget: that
 * level's record swapped, the deeper collections kept. The rule is levelSwitcher.ts; this draws it.
 */
@customElement('mateu-level-switcher')
export class MateuLevelSwitcher extends LitElement {
    /** The server's trail. */
    @property({ attribute: false }) trail: SwitchLevel[] = []
    /** The index of the level this switcher swaps. */
    @property({ type: Number }) level = 0
    /** The crumb's text (the button is named after it). */
    @property() label = ''
    /** Navigates like a crumb click (unsaved changes asked there); false when refused. */
    @property({ attribute: false }) navigate: ((route: string) => boolean | void) | undefined

    @state() private open = false
    @state() private query = ''
    @state() private active = -1
    /** The collection's own answer for the text typed, when it was asked. */
    @state() private searched: SwitcherOption[] | undefined = undefined
    @state() private panelPos: { top: number, left: number } = { top: 0, left: 0 }

    @query('button.trigger') private trigger!: HTMLButtonElement
    @query('input') private input?: HTMLInputElement

    private searchTimer: ReturnType<typeof setTimeout> | undefined
    private searchSeq = 0

    private get levelRoute(): string {
        return this.trail[this.level]?.route ?? ''
    }

    private collection() {
        return this.levelRoute ? collectionOfRecord(this.levelRoute) : undefined
    }

    private entries(): SwitcherEntry[] {
        const level = this.trail[this.level]
        if (!level) return []
        const remembered = this.collection()
        const siblings = this.searched ?? siblingsOf(remembered?.page, level.route)
        const local = switcherEntries({
            current: level.route,
            declared: level.siblings,
            siblings: this.searched ? undefined : siblings,
            recents: recentsOf(levelKeyOf(this.trail, this.level)),
            query: this.query,
        })
        if (!this.searched) return local
        // the collection's answer IS the match: shown as it came, before the local (declared, recent) lines
        const answered = switcherEntries({ current: level.route, siblings: this.searched })
        const routes = new Set(answered.map(e => e.route))
        return [...answered, ...local.filter(e => !routes.has(e.route))]
    }

    private searchable(): boolean {
        const remembered = this.collection()
        return !!remembered && !!pageLoaderOf(remembered.key)
    }

    connectedCallback(): void {
        super.connectedCallback()
        document.addEventListener('pointerdown', this.outside, true)
        window.addEventListener('resize', this.close)
    }

    disconnectedCallback(): void {
        super.disconnectedCallback()
        document.removeEventListener('pointerdown', this.outside, true)
        window.removeEventListener('resize', this.close)
        clearTimeout(this.searchTimer)
    }

    private outside = (e: Event) => {
        if (this.open && !e.composedPath().includes(this)) this.close()
    }

    private close = () => {
        if (!this.open) return
        this.open = false
        this.query = ''
        this.searched = undefined
        this.active = -1
        clearTimeout(this.searchTimer)
    }

    private toggle() {
        if (this.open) {
            this.close()
            return
        }
        const r = this.trigger.getBoundingClientRect()
        this.panelPos = { top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 328)) }
        this.open = true
    }

    protected updated(changed: PropertyValues): void {
        if (changed.has('open') && this.open) this.input?.focus()
    }

    private onInput(e: Event) {
        this.query = (e.target as HTMLInputElement).value
        this.active = -1
        this.searched = undefined
        clearTimeout(this.searchTimer)
        const text = this.query.trim()
        const remembered = this.collection()
        const loader = remembered ? pageLoaderOf(remembered.key) : undefined
        if (!text || !loader) return
        const seq = ++this.searchSeq
        this.searchTimer = setTimeout(async () => {
            try {
                const answer = await loader(0, text)
                if (seq === this.searchSeq && this.open) this.searched = siblingsOf(answer, this.levelRoute)
            } catch (err) {
                console.warn('mateu: the collection could not be searched for the switcher', err)
            }
        }, 300)
    }

    private onKey(e: KeyboardEvent, entries: SwitcherEntry[]) {
        if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            this.close()
            this.trigger?.focus()
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (entries.length === 0) return
            const step = e.key === 'ArrowDown' ? 1 : -1
            this.active = (this.active + step + entries.length) % entries.length
        } else if (e.key === 'Enter' && this.active >= 0 && entries[this.active]) {
            e.preventDefault()
            this.pick(entries[this.active])
        }
    }

    private pick(entry: SwitcherEntry) {
        if (entry.current) {
            this.close()
            return
        }
        const target = switchTarget(this.trail, this.level, entry.route)
        const remembered = this.collection()
        const declared = (this.trail[this.level]?.siblings ?? []).length > 0
        this.close()
        const went = this.navigate?.(target)
        // a record of the collection it was opened from: its previous / next keep working there
        if (went !== false && remembered && !entry.recent && !declared) linkRecord(entry.route, remembered.key)
    }

    render() {
        const entries = this.entries()
        if (!this.open && !switcherHasChoices(entries, this.searchable())) return nothing
        const name = chromeTextf('switchLevel', { label: this.label })
        const firstRecent = entries.findIndex(e => e.recent)
        return html`
            <button class="trigger" type="button" aria-label="${name}" title="${name}"
                    aria-haspopup="listbox" aria-expanded="${this.open ? 'true' : 'false'}"
                    @click="${() => this.toggle()}">▾</button>
            ${this.open ? html`
                <div class="panel" style="top: ${this.panelPos.top}px; left: ${this.panelPos.left}px">
                    <input type="search" aria-label="${chromeText('findRecord')}" placeholder="${chromeText('findRecord')}"
                           role="combobox" aria-expanded="true" aria-controls="options" aria-autocomplete="list"
                           aria-activedescendant="${this.active >= 0 ? 'option-' + this.active : nothing}"
                           .value="${this.query}"
                           @input="${(e: Event) => this.onInput(e)}"
                           @keydown="${(e: KeyboardEvent) => this.onKey(e, entries)}">
                    <ul id="options" role="listbox" aria-label="${name}">
                        ${entries.length === 0 ? html`<li class="empty" role="presentation">${chromeText('noRecordMatches')}</li>` : nothing}
                        ${entries.map((entry, i) => html`
                            ${i === firstRecent ? html`<li class="group" role="presentation">${chromeText('recentRecords')}</li>` : nothing}
                            <li id="option-${i}" role="option" aria-selected="${entry.current ? 'true' : 'false'}"
                                class="${i === this.active ? 'active' : ''} ${entry.current ? 'current' : ''}"
                                @pointerdown="${(e: Event) => e.preventDefault()}"
                                @click="${() => this.pick(entry)}">${entry.current ? html`<span class="check" aria-hidden="true">✓</span>` : nothing}${entry.text}</li>
                        `)}
                    </ul>
                </div>
            ` : nothing}
        `
    }

    static styles = [activatableFocusStyles, css`
        :host { display: inline-flex; align-items: center; }
        .trigger {
            border: none; background: transparent; cursor: pointer; font: inherit;
            color: var(--lumo-secondary-text-color, #6b7280);
            padding: 0 .2rem; border-radius: var(--lumo-border-radius-s, 4px); line-height: 1;
        }
        .trigger:hover, .trigger[aria-expanded="true"] {
            background: var(--lumo-contrast-10pct, rgba(0, 0, 0, .08));
            color: var(--lumo-body-text-color, inherit);
        }
        .trigger:focus-visible { outline: 2px solid var(--lumo-primary-color, #1676f3); outline-offset: 1px; }
        .panel {
            position: fixed; z-index: 1000; width: 20rem; max-width: calc(100vw - 16px);
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1f2937);
            border: 1px solid var(--lumo-contrast-20pct, #d1d5db);
            border-radius: var(--lumo-border-radius-m, 8px);
            box-shadow: var(--lumo-box-shadow-m, 0 8px 24px rgba(0, 0, 0, .16));
            padding: var(--lumo-space-xs, .25rem);
            font-size: var(--lumo-font-size-s, .875rem);
        }
        input {
            box-sizing: border-box; width: 100%; font: inherit;
            padding: .4rem .5rem; margin-bottom: .25rem;
            border: 1px solid var(--lumo-contrast-30pct, #9ca3af);
            border-radius: var(--lumo-border-radius-s, 4px);
            background: var(--lumo-base-color, #fff); color: inherit;
        }
        ul { list-style: none; margin: 0; padding: 0; max-height: 18rem; overflow-y: auto; }
        li[role="option"] {
            padding: .35rem .5rem; border-radius: var(--lumo-border-radius-s, 4px); cursor: pointer;
            overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        li[role="option"]:hover, li.active { background: var(--lumo-contrast-10pct, rgba(0, 0, 0, .06)); }
        li.current { font-weight: 600; }
        .check { display: inline-block; width: 1.1em; }
        li.group {
            padding: .4rem .5rem .15rem; font-size: var(--lumo-font-size-xxs, .7rem); font-weight: 600;
            text-transform: uppercase; letter-spacing: .05em; color: var(--lumo-secondary-text-color, #6b7280);
        }
        li.empty { padding: .4rem .5rem; color: var(--lumo-secondary-text-color, #6b7280); }
    `]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-level-switcher': MateuLevelSwitcher
    }
}
