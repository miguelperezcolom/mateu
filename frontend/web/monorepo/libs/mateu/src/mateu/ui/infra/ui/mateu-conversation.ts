import { css, html, LitElement, nothing } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { repeat } from 'lit/directives/repeat.js'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import type MessageListItem from '@mateu/shared/apiClients/dtos/componentmetadata/MessageListItem'
import type MessageInput from '@mateu/shared/apiClients/dtos/componentmetadata/MessageInput'
import './mateu-message-box'
import './mateu-markdown'

/** How far from the end still counts as being at the end. */
const NEAR = 64
/** What is kept under the conversation, when it fills the page. */
const BELOW = 16

/**
 * A conversation: the messages, what each one holds and what can be done with it, and — with an `input` —
 * the box to write in. Then it takes the height left on the page, the messages scroll inside it, and it
 * stays at the last one while it is being written, unless the person went up to read.
 *
 * Its texts do not fetch images (an address in a message could carry something away): an image is content.
 *
 * What a message holds (components) comes in slots, drawn by the page: `content-<n>`, `actions-<n>`.
 */
@customElement('mateu-conversation')
export class MateuConversation extends LitElement {

    @property({ attribute: false }) items: MessageListItem[] = []
    @property({ attribute: false }) input?: MessageInput
    @property() emptyText?: string

    @state() private away = false
    @query('.messages') private list?: HTMLElement

    private sizes?: ResizeObserver
    private last = 0
    private height = 0
    private movedAt = 0

    connectedCallback() {
        super.connectedCallback()
        window.addEventListener('resize', this.fit)
        if (this.list) this.watch()
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        window.removeEventListener('resize', this.fit)
        this.sizes?.disconnect()
        this.sizes = undefined
    }

    firstUpdated() { this.watch() }

    private watch() {
        this.fit()
        if (this.sizes || typeof ResizeObserver === 'undefined') return
        this.sizes = new ResizeObserver(() => { this.fit(); this.follow() })
        this.sizes.observe(this)
        this.sizes.observe(this.list!.firstElementChild!)
    }

    /** With an input it ends where the window does; one whose style says a height keeps it. */
    private fit = () => {
        if (!this.input || this.hasAttribute('sized')) return
        const top = this.getBoundingClientRect().top + window.scrollY
        const height = `${Math.max(320, window.innerHeight - top - BELOW)}px`
        if (this.style.height !== height) this.style.height = height
    }

    private follow() { if (!this.away) this.toEnd() }

    private toEnd() {
        const list = this.list
        if (!list) return
        list.scrollTop = list.scrollHeight
        this.last = list.scrollTop
        this.height = list.scrollHeight
        this.away = false
    }

    private onScroll = () => {
        const list = this.list!
        const gap = list.scrollHeight - list.scrollTop - list.clientHeight
        // Only a person going UP leaves the end. What grows below it does not, nor does a message that got
        // shorter for a moment (the browser goes up with it) before its components were drawn.
        const person = list.scrollHeight === this.height || Date.now() - this.movedAt < 300
        if (gap <= NEAR) this.away = false
        else if (list.scrollTop < this.last && person) this.away = true
        this.last = list.scrollTop
        this.height = list.scrollHeight
    }

    private moved = () => { this.movedAt = Date.now() }

    private message(item: MessageListItem, index: number) {
        return html`
            <li class="${item.mine ? 'mine' : ''}" aria-busy="${item.writing ? 'true' : nothing}">
                ${item.mine ? nothing : this.avatar(item)}
                <div class="body">
                    ${item.userName || item.time ? html`<div class="who ${item.mine && !item.time ? 'sr' : ''}">
                        ${item.userName ? html`<b>${item.userName}</b>` : nothing}${item.time ? html`<time>${item.time}</time>` : nothing}</div>` : nothing}
                    ${item.text ? html`<mateu-markdown class="text" no-remote-images .content="${item.text}"></mateu-markdown>` : nothing}
                    ${item.writing ? html`<span class="writing" role="status" aria-label="${chromeText('messageWriting')}"><i></i><i></i><i></i></span>` : nothing}
                    ${item.content?.length ? html`<div class="content"><slot name="content-${index}"></slot></div>` : nothing}
                    ${item.actions?.length ? html`<div class="actions"><slot name="actions-${index}"></slot></div>` : nothing}
                </div>
            </li>`
    }

    private avatar(item: MessageListItem) {
        return html`<span class="avatar" aria-hidden="true">${item.userImg ? html`<img src="${item.userImg}" alt="">`
            : item.userAbbr ?? item.userName?.charAt(0) ?? ''}</span>`
    }

    render() {
        return html`
            <div class="messages" tabindex="${this.input ? '0' : nothing}" @scroll="${this.onScroll}"
                 @wheel="${{ handleEvent: this.moved, passive: true }}" @touchmove="${{ handleEvent: this.moved, passive: true }}" @keydown="${this.moved}">
                <ul>${this.items.length ? repeat(this.items, (item, index) => item.id ?? index, (item, index) => this.message(item, index))
                    : this.emptyText ? html`<li class="empty">${this.emptyText}</li>` : nothing}</ul>
            </div>
            ${this.input ? html`<div class="foot">
                ${this.away ? html`<button type="button" class="end" @click="${() => this.toEnd()}">${chromeText('latestMessages')}</button>` : nothing}
                <mateu-message-box .actionId="${this.input.actionId}" .stopActionId="${this.input.stopActionId}" .placeholder="${this.input.placeholder}"
                                   .written="${this.input.text}" .attachments="${!!this.input.attachments}" .busy="${!!this.input.busy}"
                                   @message-sent="${() => this.toEnd()}"></mateu-message-box></div>` : nothing}`
    }

    static styles = css`
        :host { display: flex; flex-direction: column; align-self: stretch; width: 100%; min-width: 0; box-sizing: border-box; }
        .messages { position: relative; flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
        .messages:focus-visible { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: -2px; border-radius: .25rem; }
        .messages > ul { list-style: none; margin: 0 auto; padding: .25rem .5rem 1rem; max-width: 52rem; box-sizing: border-box; display: flex; flex-direction: column; gap: 1.5rem; }
        .messages > ul > li { display: flex; gap: .75rem; min-width: 0; }
        .avatar {
            flex: none; width: 2rem; height: 2rem; border-radius: 50%; overflow: hidden; display: grid; place-items: center; font-size: .8125rem; font-weight: 600;
            background: var(--lumo-primary-color-10pct, color-mix(in srgb, currentColor 10%, transparent)); color: var(--lumo-primary-text-color, inherit);
        }
        .avatar img { width: 100%; height: 100%; object-fit: cover; }
        .body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .5rem; }
        .who { display: flex; gap: .5rem; align-items: baseline; }
        .who b { font-weight: 600; }
        .who time { font-size: .8125em; color: var(--lumo-secondary-text-color, GrayText); }
        .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
        .text { display: block; line-height: 1.6; }
        .text > :first-child { margin-block-start: 0; }
        .text > :last-child { margin-block-end: 0; }
        .text :is(ul, ol) { margin-block: .5em; padding-inline-start: 1.5em; }
        .text li { margin-block: .25em; }
        .messages > ul > .mine { justify-content: flex-end; }
        .mine .body { flex: 0 1 auto; max-width: min(85%, 38rem); align-items: flex-end; }
        .mine .text { background: var(--lumo-contrast-5pct, color-mix(in srgb, currentColor 7%, transparent)); border-radius: 1rem; padding: .625rem 1rem; max-width: 100%; box-sizing: border-box; }
        .content { min-width: 0; }
        .mine .content { max-width: 100%; }
        .actions { display: flex; flex-wrap: wrap; gap: .25rem; font-size: .875em; margin-inline-start: -.5rem; }
        .mine .actions { margin-inline: 0 -.5rem; }
        .messages > ul > .empty { color: var(--lumo-secondary-text-color, GrayText); justify-content: center; text-align: center; padding-block: 3rem; }
        .foot { position: relative; flex: none; width: 100%; max-width: 52rem; margin-inline: auto; padding: .5rem .5rem 0; box-sizing: border-box; }
        .end {
            position: absolute; inset-block-end: calc(100% + .25rem); inset-inline-start: 50%; transform: translateX(-50%); cursor: pointer; white-space: nowrap;
            font: 500 .875rem/1.4 var(--lumo-font-family, system-ui, sans-serif); color: inherit; padding: .5rem .875rem; border-radius: 1.25rem;
            background: var(--lumo-base-color, Canvas); border: 1px solid var(--lumo-contrast-20pct, color-mix(in srgb, currentColor 20%, transparent)); box-shadow: 0 2px 8px rgb(0 0 0 / .12);
        }
        .end:focus-visible { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: 2px; }
        .writing { display: inline-flex; gap: .25rem; padding-block: .375rem; }
        .writing i { width: .4rem; height: .4rem; border-radius: 50%; background: currentColor; opacity: .3; animation: writing 1.2s infinite; }
        .writing i:nth-child(2) { animation-delay: .2s; }
        .writing i:nth-child(3) { animation-delay: .4s; }
        @keyframes writing { 30% { opacity: .9; } }
        @media (prefers-reduced-motion: reduce) { .writing i { animation: none; opacity: .6; } }
        @media (max-width: 40rem) { .avatar { display: none; } .mine .body { max-width: 92%; } }
    `
}
