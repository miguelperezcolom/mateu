// The Aura theme entry: what src/lumo.js is to io.mateu:mateu-vaadin, this is to
// io.mateu:mateu-vaadin-aura (the `--mode aura` build, see vite.config.ts). Same renderer, same
// components; the Vaadin components are themed with Aura (@vaadin/aura) exactly as Vaadin ships it,
// and Mateu's own elements follow Aura's tokens through aura-bridge.css. Mateu's modern look
// (mateu-look.css) is a Lumo layer and does not apply here: Aura is already modern.
//
// Three sheets:
//  1. Aura itself at document level, before anything else of ours (the page, the font, the tokens);
//  2. the same rules in their shadow form, adopted by every Mateu element's shadow root
//     (auraScopes.ts / auraShadowRoots.ts — Aura styles components from the tree they are in),
//     followed by aura-shadow.css (the few places Mateu's own elements need a word with Aura);
//  3. the bridge: the --lumo-* names Mateu's elements read, in Aura's terms, the colour scheme
//     following the theme attribute (the theme toggle), and the embedding firewall.
import auraCss from '@vaadin/aura/dist/aura.css?inline';
import bridgeCss from './aura-bridge.css?inline';
import shadowAdjustmentsCss from './aura-shadow.css?inline';
// App-wide compact density (data-mateu-density="compact" on <html>, libs/mateu density.ts).
import densityCss from './density-aura.css?inline';
import '@vaadin/icons/vaadin-iconset.js';
import {registerLateStyles, registerSectionCardStyles} from './vaadinStyles.js';
import {adaptForShadowRoots, firewallCss} from './auraScopes.ts';
import {adoptIntoShadowRoots} from './auraShadowRoots.ts';

registerLateStyles((registerStyles, css) => registerSectionCardStyles(registerStyles, css));

const page = document.createElement('style');
page.setAttribute('data-mateu-theme', 'aura');
page.textContent = auraCss;
document.head.prepend(page);

const shadow = new CSSStyleSheet();
shadow.replaceSync(auraCss);
const firewall = firewallCss(shadow.cssRules);
adaptForShadowRoots(shadow.cssRules, shadow);
const adjustments = new CSSStyleSheet();
adjustments.replaceSync(shadowAdjustmentsCss);
adoptIntoShadowRoots([shadow, adjustments]);

const bridge = document.createElement('style');
bridge.setAttribute('data-mateu-theme-scope', '');
bridge.textContent = `${firewall}\n${bridgeCss}\n${densityCss}`;
// after the page sheet and index.css: the bridge's body / colour-scheme rules win their ties
document.body.appendChild(bridge);
