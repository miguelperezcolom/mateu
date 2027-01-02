import { html, render } from 'lit'
import type { ConfirmationDialogTexts } from '@infra/ui/confirmationTexts.ts'
import { trapFocus, type FocusTrap } from '@infra/a11y/focusTrap.ts'

/**
 * The confirmation question Mateu asks before an action runs — an action that declares
 * `confirmationRequired`, or an action-tree item that declares `confirm` (a menu item, a toolbar
 * button). DS-neutral (Lumo custom properties with fallbacks), modal, in `<body>`.
 *
 * An ALERT DIALOG (WAI-ARIA APG): named by its title, described by its message, modal, and it owns
 * the focus while open; Escape, the backdrop and the denial button close it and run nothing.
 * `signal` closes it from outside (the component that asked went away).
 */
export const openConfirmDialog = (
    texts: ConfirmationDialogTexts,
    onConfirm: () => void,
    signal?: AbortSignal,
    /** told once when the dialog closes without a confirmation (denied, Escape, backdrop, gone) */
    onCancel?: () => void,
): void => {
    const { header, message, confirmationText, denialText, destructive } = texts
    const backdrop = document.createElement('div')
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center;background:var(--lumo-shade-30pct,rgba(0,0,0,.35));padding:1rem;'
    const card = document.createElement('div')
    card.style.cssText = 'background:var(--lumo-base-color,#fff);color:var(--lumo-body-text-color,#1a1a1a);'
        + 'border-radius:var(--lumo-border-radius-l,12px);box-shadow:var(--lumo-box-shadow-xl,0 12px 40px rgba(0,0,0,.3));'
        + 'padding:1.2rem;max-width:min(90vw,26rem);'
    const titleId = 'mateu-confirm-title-' + Math.random().toString(36).slice(2, 8)
    card.setAttribute('role', 'alertdialog')
    card.setAttribute('aria-modal', 'true')
    card.setAttribute('aria-labelledby', titleId)
    card.setAttribute('aria-describedby', titleId + '-msg')
    const modal = new AbortController()
    let trap: FocusTrap | undefined
    let answered = false
    const close = (confirmed = false) => {
        if (!answered) {
            answered = true
            if (!confirmed) onCancel?.()
        }
        modal.abort()
        trap?.release()
        if (backdrop.parentElement) backdrop.parentElement.removeChild(backdrop)
    }
    signal?.addEventListener('abort', () => close(), { signal: modal.signal })
    const btn = 'font:inherit;font-weight:600;padding:.45rem 1rem;border-radius:var(--lumo-border-radius-m,6px);cursor:pointer;'
    render(html`
        <h3 id="${titleId}" style="margin:0 0 var(--lumo-space-s,.5rem);">${header}</h3>
        <div id="${titleId}-msg" style="margin-bottom:var(--lumo-space-l,1.5rem);">${message}</div>
        <div style="display:flex;justify-content:flex-end;gap:var(--lumo-space-s,.5rem);">
            <button class="mateu-confirm-deny" style="${btn}border:1px solid var(--lumo-contrast-30pct,rgba(0,0,0,.25));background:var(--lumo-base-color,#fff);color:var(--lumo-body-text-color,#1a1a1a);"
                    @click="${() => close()}">${denialText}</button>
            <button class="mateu-confirm-accept" style="${btn}border:none;background:${destructive ? 'var(--lumo-error-color,#c62828)' : 'var(--lumo-primary-color,#1676f3)'};color:${destructive ? 'var(--lumo-error-contrast-color,#fff)' : 'var(--lumo-primary-contrast-color,#fff)'};"
                    @click="${() => { close(true); onConfirm() }}">${confirmationText}</button>
        </div>
    `, card)
    backdrop.appendChild(card)
    backdrop.addEventListener('click', (e) => {
        // the second click of a double click on the button that asked is no answer
        if (e.target === backdrop && e.detail < 2) close()
    }, { signal: modal.signal })
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() }, { signal: modal.signal })
    document.body.appendChild(backdrop)
    // a destructive question starts on the SAFE answer: Enter must not delete by accident
    trap = trapFocus(card, {
        initialFocus: () => card.querySelector<HTMLElement>(destructive ? '.mateu-confirm-deny' : '.mateu-confirm-accept'),
    })
}
