// Vaadin 25 removed the Lumo token JS modules (color, typography, sizing, spacing, style, badge,
// user-colors, utility, font-icons) — Lumo now ships as pre-assembled CSS, which also carries every
// component's shadow styles (the `@media lumo_components_*` blocks Vaadin injects into each shadow
// root). We import those stylesheets as inline strings (`?inline`) and inject them at runtime into
// the global <style> below, so the styles apply wherever mateu-vaadin.js is loaded, without
// depending on an extracted <link>.
//
// NOT imported any more: the Lumo `.js` mixins (field-button, menu-overlay, overlay,
// required-field). They are deprecated (each one logs "Lumo .js mixins are deprecated and will be
// removed in V26" in every page's console) and their cssText targeted `[part=…]` / `:host`
// selectors that only exist inside shadow roots, so injected at document level they matched
// nothing — the components get those styles from lumo.css above.
import lumoCss from '@vaadin/vaadin-lumo-styles/dist/lumo.css?inline';
import utilityCss from '@vaadin/vaadin-lumo-styles/dist/utility.css?inline';
// Mateu's look: a token layer over Lumo (outlined fields, softer corners, slate neutrals). Injected
// LAST, after the scoped token firewall below — see the comment at the top of mateu-look.css.
import mateuLookCss from './mateu-look.css?inline';
import lagoonCss from './lagoon.css?inline';
import lecturaCss from './lectura.css?inline';
import ledgerCss from './ledger.css?inline';
// App-wide compact density (data-mateu-density="compact" on <html>, libs/mateu density.ts).
import densityCss from './density-lumo.css?inline';
import '@vaadin/icons/vaadin-iconset.js';

import {registerLateStyles, registerSectionCardStyles} from './vaadinStyles.js';

// Section cards render borderless (vaadinStyles.js), and the grid gets Mateu's look.
registerLateStyles((registerStyles, css) => {
  registerSectionCardStyles(registerStyles, css);
  // Grid: a quiet header band and a row hover, in Mateu's look. Everything comes from
  // mateu-look.css tokens, and every fallback is a no-op (a transparent overlay, Lumo's own weight),
  // so a classic look (data-mateu-look="classic": tokens unset) is stock Lumo. The tints are
  // background-IMAGE overlays, so a selected row's own background still shows through.
  registerStyles(
      'vaadin-grid',
      css`
        [part~='body-cell'] {
          font-variant-numeric: var(--mateu-grid-numerals, inherit);
        }
        /* A separate line survives hover and leaves the keyboard outline intact. */
        [part~='selected-row-cell'][part~='first-column-cell'] ::slotted(vaadin-grid-cell-content) {
          box-shadow: var(--mateu-grid-selection-mark, revert);
        }
        :host([dir='rtl']) [part~='selected-row-cell'][part~='first-column-cell'] ::slotted(vaadin-grid-cell-content) {
          box-shadow: var(--mateu-grid-selection-mark-rtl, revert);
        }
        [part~='header-cell'] {
          background-image: linear-gradient(
              var(--mateu-grid-header-overlay, transparent), var(--mateu-grid-header-overlay, transparent));
          color: var(--mateu-grid-header-color, inherit);
          font-weight: var(--mateu-grid-header-font-weight, 500);
        }
        [part~='row']:hover [part~='body-cell'] {
          background-image: linear-gradient(
              var(--mateu-grid-row-hover-overlay, transparent), var(--mateu-grid-row-hover-overlay, transparent));
        }
      `,
  );
});

const sheet = document.createElement('style')
sheet.innerHTML = `
${lumoCss}
${utilityCss}
`;
document.body.appendChild(sheet);

// ── Theming isolation for embedding ──────────────────────────────────────────────────────────
// The block above declares Lumo's --lumo-*/--vaadin-* tokens at DOCUMENT scope (:where(:root)).
// That is fine when Mateu owns the page, but shadow DOM does NOT stop custom properties from
// inheriting across the boundary — so an embedded Mateu app would inherit whatever tokens a host
// page declares on its own :root, repainting every component.
//
// The firewall is PROXIMITY: re-emit Lumo's ROOT token blocks scoped to the <mateu-ui>/<mateu-ux>
// container. The container is a CLOSER ancestor than the host's :root, so every element inside
// resolves each token from the container and the host's value can never win. `mateu-ui` mirrors
// the document `theme` attribute (libs/mateu themeScope), so the scoped dark palette tracks it.
// This only ADDS a nearer declaration of the same values, so a standalone app is unchanged.
function scopedRootTokens(cssText, scopes) {
  const list = scopes.split(',').map((s) => s.trim());
  const scoped = (suffix) => list.map((s) => s + suffix).join(',');
  const rules = [`${scoped('')}{color-scheme:light dark}`];
  const grab = (selector, suffix) => {
    // Lumo's root token blocks are FLAT declaration lists, so a block runs to the next `}`.
    const re = new RegExp(
        selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'g');
    let m;
    while ((m = re.exec(cssText)) !== null) {
      const decls = m[1].trim();
      if (decls) rules.push(`${scoped(suffix)}{${decls}}`);
    }
  };
  grab(':where(:host),:where(:root)', '');
  grab(':host,:root', '');
  grab(':host([theme~=dark]),[theme~=dark]', '[theme~=dark]');
  grab(':host([theme~=light-dark]),[theme~=light-dark]', '[theme~=light-dark]');
  return rules.join('\n');
}

const scopedSheet = document.createElement('style');
scopedSheet.setAttribute('data-mateu-theme-scope', '');
scopedSheet.textContent = scopedRootTokens(lumoCss, 'mateu-ui,mateu-ux');
document.head.appendChild(scopedSheet);

const lookSheet = document.createElement('style');
lookSheet.setAttribute('data-mateu-look', '');
// Named looks only match hosts that opt in. Keep compact density last.
lookSheet.textContent = mateuLookCss + '\n' + lagoonCss + '\n' + ledgerCss + '\n' + lecturaCss;
// after BOTH Lumo sheets (the global one is in <body>), so it wins every equal-specificity tie
document.body.appendChild(lookSheet);

const densitySheet = document.createElement('style');
densitySheet.setAttribute('data-mateu-density-tokens', '');
densitySheet.textContent = densityCss;
// after the look: a compact app re-tunes the same tokens
document.body.appendChild(densitySheet);
