// Styles both Vaadin themes' entries (lumo.js, aura.js) register into Vaadin components' shadow roots.
import {css, registerStyles} from '@vaadin/vaadin-themable-mixin/register-styles.js';

// Runs `register` (registerStyles calls) with Vaadin's post-finalize warning silenced.
//
// The registrations necessarily come AFTER the components are defined: the bundler hoists the
// Vaadin vendor chunk (which defines every component, and holds registerStyles itself) ahead of the
// theme entry's body. registerStyles then still restyles the finalized class and its instances, but
// warns "The custom element definition for vaadin-card was finalized before a style module was
// registered" on every page. That warning is expected here, so it is silenced for THESE calls only —
// with the switch the warning itself names — and the previous value is restored right after, so a
// late registration anywhere else still warns.
export function registerLateStyles(register) {
  const vaadinGlobal = (window.Vaadin = window.Vaadin || {});
  const suppressedBefore = vaadinGlobal.suppressPostFinalizeStylesWarning;
  vaadinGlobal.suppressPostFinalizeStylesWarning = true;
  try {
    register(registerStyles, css);
  } finally {
    vaadinGlobal.suppressPostFinalizeStylesWarning = suppressedBefore;
  }
}

// Mateu @Section cards render borderless (like a plain div) in the Vaadin renderer, whatever the
// theme. Every section card carries the `mateu-section` marker class (SectionFormRenderer); we keep
// the <vaadin-card> element intact — the @Toc index, scrollspy and sticky logic still enumerate
// `vaadin-card.mateu-section` in the DOM — and only strip the card chrome. With plain properties, not
// the card's custom ones (--vaadin-card-padding…): those are INHERITED, and took the padding away
// from the cards inside the section too (a nested form's fields touched its border). This is injected into every vaadin-card's shadow DOM (the cards live inside
// mateu-component's shadow root, which no document stylesheet reaches), scoped to section cards.
export const registerSectionCardStyles = (registerStyles, css) =>
  registerStyles(
      'vaadin-card',
      css`
        :host(.mateu-section) {
          border-width: 0 !important;
          background: transparent !important;
          box-shadow: none !important;
          padding: 0 !important;
        }
      `,
  );
