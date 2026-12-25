import { css, html, LitElement, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { announce } from '@infra/a11y/announcer.ts'
import { trapFocus, type FocusTrap } from '@infra/a11y/focusTrap.ts'
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts'
import '@infra/ui/mateu-record-merge.ts'
import type RecordMerge from '@mateu/shared/apiClients/dtos/componentmetadata/RecordMerge'
import type { LogEntry } from '../types.ts'
import { recordTitleOf, trimSlashes } from '../localAnswers.ts'
import { OFFLINE_RESOLVE_ACTION } from '../conflicts.ts'
import type { OfflineStatus } from '../offlineSession.ts'
import { agoText, indicatorText, localizedRefusal, type OfflineTexts } from '../offlineTexts.ts'
import { OPEN_SYNC_PANEL, offlineUi, pageLocale, type OfflineUi } from './offlineUi.ts'


/**
 * The Sync panel (offline-sync.md §7), the web twin of the phone's Sync screen: what waits to be sent,
 * in order; what needs the user — a refusal with the server's words (Try again / Edit / Discard), a
 * conflict (Resolve: the RecordMerge built on the device, its decision sent as a new change on the
 * server's current version); the data kept per dataset with its last sync; Sync now.
 *
 * One per document, mounted by webOffline.ts on `document.body`, opened by the header's indicator
 * (`mateu-open-sync-panel`). A modal dialog: it takes the focus, traps it, Escape closes it and the
 * focus goes back where it was. Design-system neutral (Lumo custom properties with fallbacks).
 */
@customElement('mateu-sync-panel')
export class MateuSyncPanel extends LitElement {

    @state() private open = false
    @state() private status: OfflineStatus | null = null
    @state() private entries: LogEntry[] = []
    @state() private merge: RecordMerge | null = null
    /** the change whose Discard waits for its confirmation */
    @state() private confirming: string | null = null

    private ui: OfflineUi | null = null
    private stopUi?: () => void
    private stopStatus?: () => void
    private trap: FocusTrap | null = null

    private readonly onOpen = () => this.show()
    private readonly onKey = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !this.open) return
        e.stopPropagation()
        if (this.merge) this.merge = null
        else this.close()
    }

    connectedCallback() {
        super.connectedCallback()
        window.addEventListener(OPEN_SYNC_PANEL, this.onOpen)
        this.stopUi = offlineUi.subscribe((ui) => {
            this.stopStatus?.()
            this.ui = ui
            this.stopStatus = ui?.session.subscribe((status) => {
                this.status = status
                if (this.open) void this.reload()
            })
        })
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        window.removeEventListener(OPEN_SYNC_PANEL, this.onOpen)
        this.stopUi?.()
        this.stopStatus?.()
        this.trap?.release()
        this.trap = null
    }

    async show() {
        if (!this.ui) return
        this.open = true
        this.merge = null
        this.confirming = null
        await this.reload()
        await this.updateComplete
        const dialog = this.renderRoot.querySelector('[role="dialog"]') as HTMLElement | null
        if (dialog && !this.trap) this.trap = trapFocus(dialog)
    }

    close() {
        this.open = false
        this.merge = null
        this.trap?.release()
        this.trap = null
    }

    private async reload() {
        this.entries = this.ui ? await this.ui.session.entries() : []
    }

    private texts(): OfflineTexts {
        return offlineUi.texts()
    }

    private describe(e: LogEntry): string {
        const t = this.texts()
        if (e.kind === 'action') {
            const a = (e.action ?? {}) as unknown as Record<string, unknown>
            return `${t.action} · ${String(a['label'] || a['actionId'] || '')}`
        }
        const op = e.op === 'create' ? t.opCreate : e.op === 'delete' ? t.opDelete : t.opUpdate
        const pack = this.ui?.session.packOfDataset(e.dataset) ?? {}
        return `${op} · ${recordTitleOf(pack, (e.record ?? e.changedFields ?? {}) as Record<string, unknown>, e.key)}`
    }

    private refusal(e: LogEntry): string {
        const t = this.texts()
        if (e.status === 'conflict') return t.conflict
        if (e.status === 'blocked') return t.blocked
        const fields = Object.entries(e.error?.fieldErrors ?? {}).map(([f, m]) => `${f}: ${localizedRefusal(m, t)}`)
        return t.rejected([localizedRefusal(e.error?.message, t), ...fields].filter(Boolean).join(' · '))
    }

    private async syncNow() {
        if (!this.ui) return
        await this.ui.syncNow()
        await this.reload()
        if (this.ui) announce(indicatorText(this.texts(), this.ui.session.status))
    }

    private async resolve(e: LogEntry) {
        const view = await this.ui?.session.conflictView(e.changeId)
        this.merge = (view?.['metadata'] as RecordMerge | undefined) ?? null
    }

    /** The merge's button (`_offline-resolve`): never reaches a server, the session answers it. */
    private async onMergeAction(event: Event) {
        const detail = (event as CustomEvent).detail as { actionId?: string, parameters?: Record<string, unknown> } | undefined
        if (detail?.actionId !== OFFLINE_RESOLVE_ACTION) return
        event.stopPropagation()
        await this.ui?.session.resolve(detail.parameters ?? {})
        this.merge = null
        await this.reload()
    }

    private async discard(e: LogEntry) {
        if (this.confirming !== e.changeId) {
            this.confirming = e.changeId
            return
        }
        this.confirming = null
        await this.ui?.session.discard(e.changeId)
        await this.reload()
    }

    private edit(e: LogEntry) {
        const pack = this.ui?.session.packOfDataset(e.dataset)
        if (!pack || !this.ui?.openRoute) return
        this.close()
        this.ui.openRoute(`${trimSlashes(pack.route)}/${encodeURIComponent(e.key)}/edit`)
    }

    private item(e: LogEntry, attention: boolean) {
        const t = this.texts()
        const what = this.describe(e)
        const named = (verb: string) => `${verb}: ${what}`
        return html`<li class="item" data-testid="${attention ? 'sync-attention-item' : 'sync-pending-item'}">
            <div class="what">${what}</div>
            <div class="meta">${attention ? this.refusal(e) : t.waitingSince(new Date(e.madeAt).toLocaleString(pageLocale()))}</div>
            ${this.confirming === e.changeId ? html`<div class="meta" role="alert">${t.discardConfirm}</div>` : nothing}
            <div class="actions">
                ${e.status === 'conflict' ? html`<button type="button" class="primary" aria-label="${named(t.resolve)}" @click="${() => this.resolve(e)}">${t.resolve}</button>` : nothing}
                ${e.status === 'rejected' ? html`<button type="button" aria-label="${named(t.tryAgain)}" @click="${() => this.ui?.session.retry(e.changeId)}">${t.tryAgain}</button>` : nothing}
                ${e.status === 'rejected' && e.kind === 'change' && e.op !== 'delete' && this.ui?.openRoute
                    ? html`<button type="button" aria-label="${named(t.edit)}" @click="${() => this.edit(e)}">${t.edit}</button>` : nothing}
                <button type="button" class="${this.confirming === e.changeId ? 'danger' : ''}" aria-label="${named(t.discard)}" @click="${() => this.discard(e)}">${t.discard}</button>
                ${this.confirming === e.changeId ? html`<button type="button" @click="${() => { this.confirming = null }}">${t.close}</button>` : nothing}
            </div>
        </li>`
    }

    render() {
        if (!this.open || !this.ui) return nothing
        const t = this.texts()
        const status = this.status
        const attention = this.entries.filter((e) => e.status === 'rejected' || e.status === 'conflict' || e.status === 'blocked')
        const pending = this.entries.filter((e) => e.status === 'pending' || e.status === 'sending')
        const notice = this.ui.notice?.() ?? null
        const datasets = (status?.datasets ?? []).filter((d) => d.direction.toLowerCase() !== 'up')
        return html`<div class="backdrop" @click="${(e: Event) => { if (e.target === e.currentTarget) this.close() }}">
            <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="sync-title" data-testid="sync-screen"
                 tabindex="-1" @keydown="${this.onKey}" @action-requested="${this.onMergeAction}">
                <header>
                    <h2 id="sync-title">${t.syncTitle}</h2>
                    <button type="button" class="primary" ?disabled="${!!status?.syncing}" @click="${() => this.syncNow()}">${t.syncNow}</button>
                </header>
                ${this.merge ? html`
                    <div class="body">
                        <mateu-record-merge .merge="${this.merge}"></mateu-record-merge>
                    </div>
                    <footer><button type="button" @click="${() => { this.merge = null }}">${t.close}</button></footer>
                ` : html`
                    <div class="body">
                        ${notice ? html`<p class="meta" data-testid="sync-notice">${notice}</p>` : nothing}
                        ${attention.length ? html`<h3>${t.attentionHeading}</h3><ul>${attention.map((e) => this.item(e, true))}</ul>` : nothing}
                        <h3>${t.pendingHeading}</h3>
                        ${pending.length ? html`<ul>${pending.map((e) => this.item(e, false))}</ul>` : notice ? nothing : html`<p class="meta">${t.nothingPending}</p>`}
                        <h3>${t.datasetsHeading}</h3>
                        <ul>${datasets.map((d) => html`<li class="item" data-testid="sync-dataset-${d.name}">
                            <div class="what">${d.name}</div>
                            <div class="meta">${d.lastSyncedAt !== null ? `${t.readyForOffline(d.records)} · ${t.lastSynced(agoText(t, d.lastSyncedAt))}` : t.notDownloaded}</div>
                            ${d.skipped ? html`<div class="actions"><button type="button" aria-label="${`${d.skipped === 'wifiOnly' ? t.downloadWifi : t.downloadOnDemand}: ${d.name}`}"
                                @click="${() => this.ui?.session.download(d.name)}">${d.skipped === 'wifiOnly' ? t.downloadWifi : t.downloadOnDemand}</button></div>` : nothing}
                        </li>`)}</ul>
                    </div>
                    <footer><button type="button" @click="${() => this.close()}">${t.close}</button></footer>
                `}
            </div>
        </div>`
    }

    static styles = [activatableFocusStyles, css`
        :host { display: contents; }
        .backdrop {
            position: fixed; inset: 0; z-index: 2500;
            display: flex; align-items: center; justify-content: center;
            padding: 1rem;
            background: var(--lumo-shade-40pct, rgba(0, 0, 0, .4));
        }
        .dialog {
            display: flex; flex-direction: column; gap: .75rem;
            width: min(40rem, 100%); max-height: 90vh;
            padding: 1rem 1.25rem;
            border-radius: var(--lumo-border-radius-l, .75rem);
            background: var(--lumo-base-color, #fff);
            color: var(--lumo-body-text-color, #1a1a1a);
            box-shadow: var(--lumo-box-shadow-l, 0 8px 32px rgba(0, 0, 0, .3));
            font-family: var(--lumo-font-family, inherit);
        }
        header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
        h2 { margin: 0; font-size: var(--lumo-font-size-xl, 1.375rem); }
        h3 { margin: 1rem 0 .25rem; font-size: var(--lumo-font-size-m, 1rem); }
        .body { overflow: auto; }
        ul { list-style: none; margin: 0; padding: 0; }
        .item { padding: .5rem 0; border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, .1)); }
        .what { font-weight: 600; }
        .meta { color: var(--lumo-secondary-text-color, #555); font-size: var(--lumo-font-size-s, .875rem); }
        .warning { color: var(--lumo-error-text-color, #b3261e); }
        .actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .35rem; }
        footer { display: flex; justify-content: flex-end; }
        button {
            min-height: 2rem; padding: 0 .85rem;
            border: 1px solid var(--lumo-contrast-30pct, rgba(0, 0, 0, .3));
            border-radius: var(--lumo-border-radius-m, .375rem);
            background: transparent; color: inherit; font: inherit; cursor: pointer;
        }
        button.primary { background: var(--lumo-primary-color, #1a73e8); border-color: transparent; color: var(--lumo-primary-contrast-color, #fff); }
        button.danger { border-color: var(--lumo-error-color, #b3261e); color: var(--lumo-error-text-color, #b3261e); }
        button:disabled { opacity: .5; cursor: default; }
        button:focus-visible { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: 2px; }
    `]
}

let mounted: MateuSyncPanel | null = null

/** Mounts the document's single Sync panel (idempotent). */
export const mountSyncPanel = (): MateuSyncPanel | null => {
    if (typeof document === 'undefined' || !document.body) return null
    if (mounted?.isConnected) return mounted
    mounted = document.createElement('mateu-sync-panel')
    document.body.appendChild(mounted)
    return mounted
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-sync-panel': MateuSyncPanel
    }
}
