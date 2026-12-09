import { css, html, LitElement, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { announce } from '@infra/a11y/announcer.ts'
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts'
import type { OfflineSession, OfflineStatus } from '../offlineSession.ts'
import { indicatorText } from '../offlineTexts.ts'
import { offlineUi, openSyncPanel, type OfflineUi } from './offlineUi.ts'

/**
 * The app header's sync indicator (offline-sync.md §7): synced · syncing · N pending · N need
 * attention; pressing it opens the Sync panel. Rendered by every web shell's header for an app with
 * `AppDto.offline` (appRenderer.ts draws the tag), defined only once the offline machinery loaded —
 * until then the tag is an empty unknown element. Design-system neutral: Lumo custom properties with
 * plain fallbacks; the tones are the always-light pastels of the page banners.
 */
@customElement('mateu-sync-indicator')
export class MateuSyncIndicator extends LitElement {

    @state() private status: OfflineStatus | null = null

    private ui: OfflineUi | null = null
    private stopUi?: () => void
    private stopStatus?: () => void
    private said = ''

    connectedCallback() {
        super.connectedCallback()
        this.stopUi = offlineUi.subscribe((ui) => this.follow(ui))
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.stopUi?.()
        this.stopStatus?.()
    }

    private follow(ui: OfflineUi | null) {
        this.stopStatus?.()
        this.ui = ui
        this.status = null
        const session: OfflineSession | undefined = ui?.session
        this.stopStatus = session?.subscribe((status) => {
            this.status = status
            this.tell(status)
        })
    }

    /** Says a change of state that matters (not every tick): a sync over, something needing attention. */
    private tell(status: OfflineStatus) {
        if (status.syncing) return
        const text = indicatorText(offlineUi.texts(), status)
        if (this.said && text !== this.said) announce(text)
        this.said = text
    }

    render() {
        const status = this.status
        if (!this.ui || !status?.active) return nothing
        const t = offlineUi.texts()
        const label = indicatorText(t, status)
        const tone = status.attention > 0 ? 'attention' : status.pending > 0 ? 'pending' : 'synced'
        const glyph = status.syncing ? '↻' : status.attention > 0 ? '!' : status.pending > 0 ? '↑' : '✓'
        return html`<button type="button" class="indicator ${tone}" data-testid="sync-indicator"
                aria-label="${t.indicatorLabel(label)}" aria-haspopup="dialog"
                @click="${() => openSyncPanel(this)}">
            <span class="glyph ${status.syncing ? 'spin' : ''}" aria-hidden="true">${glyph}</span>
            <span class="label">${label}</span>
        </button>`
    }

    static styles = [activatableFocusStyles, css`
        :host { display: inline-flex; flex-shrink: 0; }
        .indicator {
            display: inline-flex;
            align-items: center;
            gap: .35rem;
            min-height: 2rem;
            padding: 0 .75rem;
            border: 0;
            border-radius: 1rem;
            font: inherit;
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--mateu-sync-ink, #1a1a1a);
            cursor: pointer;
            background: var(--mateu-sync-ok-bg, #e3f4e8);
            white-space: nowrap;
        }
        .indicator.pending { background: var(--mateu-sync-pending-bg, #fff4ce); }
        .indicator.attention { background: var(--mateu-sync-attention-bg, #fde7e9); }
        .indicator:focus-visible { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: 2px; }
        .glyph { font-weight: 700; }
        .spin { display: inline-block; animation: spin 1s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
        @media (max-width: 40rem) { .label { display: none; } }
    `]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-sync-indicator': MateuSyncIndicator
    }
}
