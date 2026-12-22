import { css, html, LitElement, PropertyValues } from "lit";
import { safeHref } from "@infra/ui/safeNavigate.ts";

const escapeHtml = (text: unknown): string => String(text ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
import { customElement, property, state } from 'lit/decorators.js';
import 'cookieconsent/build/cookieconsent.min.js';
import { chromeText } from '@infra/ui/chromeTexts.ts'


@customElement('mateu-cookie-consent')
export class MateuCookieConsent extends LitElement {

    @property()
    message = chromeText('cookiesMessage')

    @property()
    dismiss = chromeText('cookiesDismiss')

    @property()
    learnMore = 'Learn more'

    @property()
    learnMoreLink = 'https://cookiesandyou.com/';

    @property()
    showLearnMore = true

    @property()
    position = 'top'

    @property()
    cookieName = 'mateu-cookieconsent'

    @state()
    _css: any


    /**
     * The library's banner. cookieconsent inserts it into document.body (it knows nothing of our
     * shadow root), so it must be looked up in the DOCUMENT: a shadow-root @query never found it,
     * which left the banner without role="alert", without Enter/Space on its dismiss link, and
     * behind on the page after this element was removed (a second banner on every re-connect).
     */
    private get popup(): HTMLElement | null {
        return document.querySelector('.cc-window[aria-label="cookieconsent"]') // i18n-ok: the library's own marker
    }

    protected updated(_changedProperties: PropertyValues) {
        super.updated(_changedProperties);
    }

    connectedCallback() {
        super.connectedCallback();
        // CSS is global so it must be injected into head...
        this._css = document.createElement('style');
        // prettier-ignore
        this._css.innerText = '.cc-window{opacity:1;transition:opacity 1s ease}.cc-window.cc-invisible{opacity:0}.cc-animate.cc-revoke{transition:transform 1s ease}.cc-animate.cc-revoke.cc-top{transform:translateY(-2em)}.cc-animate.cc-revoke.cc-bottom{transform:translateY(2em)}.cc-animate.cc-revoke.cc-active.cc-bottom,.cc-animate.cc-revoke.cc-active.cc-top,.cc-revoke:hover{transform:translateY(0)}.cc-grower{max-height:0;overflow:hidden;transition:max-height 1s}.cc-link,.cc-revoke:hover{text-decoration:underline}.cc-revoke,.cc-window{position:fixed;overflow:hidden;box-sizing:border-box;font-family:Helvetica,Calibri,Arial,sans-serif;font-size:16px;line-height:1.5em;display:flex;flex-wrap:nowrap;z-index:9999}.cc-window.cc-static{position:static}.cc-window.cc-floating{padding:2em;max-width:24em;flex-direction:column}.cc-window.cc-banner{padding:1em 1.8em;width:100%;flex-direction:row}.cc-revoke{padding:.5em}.cc-header{font-size:18px;font-weight:700}.cc-btn,.cc-close,.cc-link,.cc-revoke{cursor:pointer}.cc-link{opacity:.8;display:inline-block;padding:.2em}.cc-link:hover{opacity:1}.cc-link:active,.cc-link:visited{color:initial}.cc-btn{display:block;padding:.4em .8em;font-size:.9em;font-weight:700;border-width:2px;border-style:solid;text-align:center;white-space:nowrap}.cc-banner .cc-btn:last-child{min-width:140px}.cc-highlight .cc-btn:first-child{background-color:transparent;border-color:transparent}.cc-highlight .cc-btn:first-child:focus,.cc-highlight .cc-btn:first-child:hover{background-color:transparent;text-decoration:underline}.cc-close{display:block;position:absolute;top:.5em;right:.5em;font-size:1.6em;opacity:.9;line-height:.75}.cc-close:focus,.cc-close:hover{opacity:1}.cc-revoke.cc-top{top:0;left:3em;border-bottom-left-radius:.5em;border-bottom-right-radius:.5em}.cc-revoke.cc-bottom{bottom:0;left:3em;border-top-left-radius:.5em;border-top-right-radius:.5em}.cc-revoke.cc-left{left:3em;right:unset}.cc-revoke.cc-right{right:3em;left:unset}.cc-top{top:1em}.cc-left{left:1em}.cc-right{right:1em}.cc-bottom{bottom:1em}.cc-floating>.cc-link{margin-bottom:1em}.cc-floating .cc-message{display:block;margin-bottom:1em}.cc-window.cc-floating .cc-compliance{flex:1 0 auto}.cc-window.cc-banner{align-items:center}.cc-banner.cc-top{left:0;right:0;top:0}.cc-banner.cc-bottom{left:0;right:0;bottom:0}.cc-banner .cc-message{flex:1}.cc-compliance{display:flex;align-items:center;align-content:space-between}.cc-compliance>.cc-btn{flex:1}.cc-btn+.cc-btn{margin-left:.5em}@media print{.cc-revoke,.cc-window{display:none}}@media screen and (max-width:900px){.cc-btn{white-space:normal}}@media screen and (max-width:414px) and (orientation:portrait),screen and (max-width:736px) and (orientation:landscape){.cc-window.cc-top{top:0}.cc-window.cc-bottom{bottom:0}.cc-window.cc-banner,.cc-window.cc-left,.cc-window.cc-right{left:0;right:0}.cc-window.cc-banner{flex-direction:column}.cc-window.cc-banner .cc-compliance{flex:1}.cc-window.cc-floating{max-width:none}.cc-window .cc-message{margin-bottom:1em}.cc-window.cc-banner{align-items:unset}}.cc-floating.cc-theme-classic{padding:1.2em;border-radius:5px}.cc-floating.cc-type-info.cc-theme-classic .cc-compliance{text-align:center;display:inline;flex:none}.cc-theme-classic .cc-btn{border-radius:5px}.cc-theme-classic .cc-btn:last-child{min-width:140px}.cc-floating.cc-type-info.cc-theme-classic .cc-btn{display:inline-block}.cc-theme-edgeless.cc-window{padding:0}.cc-floating.cc-theme-edgeless .cc-message{margin:2em 2em 1.5em}.cc-banner.cc-theme-edgeless .cc-btn{margin:0;padding:.8em 1.8em;height:100%}.cc-banner.cc-theme-edgeless .cc-message{margin-left:1em}.cc-floating.cc-theme-edgeless .cc-btn+.cc-btn{margin-left:0}';
        document.head.appendChild(this._css);

        this.__updatePopup();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.__closePopup();
        if (this._css.isConnected) {
            this._css.remove();
        }
    }

    /** @private */
    __closePopup() {
        const popup = this.popup;
        if (popup) {
            popup.parentNode?.removeChild(popup);
        }
    }


    /**
     * Shows the popup even if the user has seen it before.
     * @protected
     */
    _show() {
        const popup = this.popup;
        if (popup) {
            popup.classList.remove('cc-invisible');
            popup.style.display = '';
        }
    }

    /** @private */
    // eslint-disable-next-line @typescript-eslint/max-params
    __updatePopup() {
        this.__closePopup();

        // a text the page does not declare arrives as undefined, over the property's default
        const message = this.message ?? chromeText('cookiesMessage')
        const dismiss = this.dismiss ?? chromeText('cookiesDismiss')
        const learnMore = this.learnMore ?? 'Learn more'
        const learnMoreLink = this.learnMoreLink ?? 'https://cookiesandyou.com/'

        ;(window as any).cookieconsent.initialise({
            palette: {
                popup: {
                    background: '#000',
                },
                button: {
                    // Cannot use a lumo color 'as is' due to
                    // https://github.com/vaadin/vaadin-lumo-styles/issues/22
                    // var(--lumo-primary-color) at 0.95 opacity
                    background: 'rgba(22, 118, 243, 0.95)',
                    hover: 'rgba(22, 118, 243, 1)',
                },
            },
            showLink: this.showLearnMore,
            content: {
                message,
                dismiss,
                link: learnMore,
                href: learnMoreLink,
            },
            cookie: {
                name: this.cookieName ?? 'mateu-cookieconsent',
            },
            position: this.position,
            elements: {
                // the library injects these strings as HTML: the texts are data, so escape them
                messagelink: `<span id="cookieconsent:desc" class="cc-message">${escapeHtml(message)} <a tabindex="0" class="cc-link" href="${escapeHtml(safeHref(learnMoreLink) ?? '#')}" target="_blank" rel="noopener noreferrer nofollow">${escapeHtml(learnMore)}</a></span>`,
                dismiss: `<a tabindex="0" class="cc-btn cc-dismiss">${escapeHtml(dismiss)}</a>`,
            },
        });

        const popup = this.popup;
        if (popup) {
            // NVDA announces a popup appearance only if the role is alert
            popup.setAttribute('role', 'alert');

            // In order to make an `<a>` element act as a button, setting
            // `role="button"` is not enough: https://developer.mozilla.org/en-US
            // /docs/Web/Accessibility/ARIA/ARIA_Techniques/Using_the_button_role
            const dismissButton = popup.querySelector('a.cc-btn') as HTMLElement;
            dismissButton?.addEventListener('keydown', (event) => {
                const SPACE = 32;
                const ENTER = 13;
                const key = event.keyCode || event.which;
                if (key === SPACE || key === ENTER) {
                    dismissButton.click();
                }
            });
        }
    }


    render() {
        return html`
       `
    }

    static styles = css`
  `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-cookie-consent': MateuCookieConsent
    }
}


