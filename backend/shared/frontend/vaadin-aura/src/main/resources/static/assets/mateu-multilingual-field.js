
import{N as e,O as t,T as n,c as r,o as i,s as a,w as o}from"./vendor-lit.js";import{i as s,r as c}from"./chromeTexts.js";import{_t as l}from"./mateu-vaadin-aura.js";var u=(e,t)=>{if(!e)return;if(Array.isArray(e)){let n=e.find(e=>e?.key==t);return n?.value==null?void 0:String(n.value)}let n=e[t];return n==null?void 0:String(n)};function d(e){let t=[];for(let n of(e??``).split(`,`)){let e=n.trim();e&&!t.includes(e)&&t.push(e)}return t}function f(e){let t=d(u(e,`languages`)),n=u(e,`translateActionId`)?.trim()||void 0;return{languages:t.length?t:[`en`],multiline:u(e,`multiline`)===`true`,translatable:u(e,`translatable`)!==`false`,autoTranslate:u(e,`autoTranslate`)===`true`,translateActionId:n}}function p(e){if(!e||typeof e!=`object`||Array.isArray(e))return{};let t={};for(let[n,r]of Object.entries(e))r!=null&&(t[n]=String(r));return t}var m=e=>!!e&&/\S/.test(e),h=e=>e.split(/[-_]/)[0].toLowerCase();function g(e,t){let n=t?.trim();if(n){if(e.includes(n))return n;let t=e.find(e=>h(e)===h(n));if(t)return t}return e[0]??`en`}function _(e,t){if(t&&m(e[t]))return e[t];if(t){let n=Object.keys(e).find(n=>h(n)===h(t)&&m(e[n]));if(n)return e[n]}return Object.values(e).find(m)??``}function v(e,t,n){let r={...e};return n===``?delete r[t]:r[t]=n,r}function y(e,t,n,r,i){let a=e.languages.filter(e=>e!==t),o=a.filter(e=>!m(n[e])||r.has(e));return o.length||!i?o:a}function b(e,t,n){return{_text:e,_from:t,_targets:n}}function x(e){let t=e?.fragments;for(let e of t??[]){let t=e?.data?._translations;if(t&&typeof t==`object`)return p(t)}return{}}function S(e,t,n,r){let i={...e},a=new Set(t),o=!1;for(let[t,s]of Object.entries(n))t in r&&(e[t]??``)===r[t]&&m(s)&&i[t]!==s&&(i[t]=s,a.add(t),o=!0);return{texts:i,machine:a,changed:o}}function C(e,t){let n={};for(let r of t)n[r]=e[r]??``;return n}function w(e,t){try{let n=new Intl.DisplayNames([t||`en`],{type:`language`}).of(e);if(n&&n!==e)return n.charAt(0).toLocaleUpperCase(t||`en`)+n.slice(1)}catch{}return e}var T=6e4,E=()=>typeof document<`u`&&document.documentElement.lang||void 0,D=class extends o{constructor(...e){super(...e),this.fieldId=``,this.label=``,this.readOnly=!1,this.required=!1,this.invalid=!1,this.showAll=!1,this.machine=new Set,this.translating=!1,this.failed=!1}config(){return f(this.fieldAttributes)}texts(){return p(this.value)}get currentLanguage(){let e=this.config().languages;return this.language&&e.includes(this.language)?this.language:g(e,E())}get autoOn(){return this.auto??this.config().autoTranslate}get canTranslate(){let e=this.config();return!this.readOnly&&!!e.translateActionId&&e.translatable&&e.languages.length>1}emit(e){this.value=e,this.dispatchEvent(new CustomEvent(`value-changed`,{detail:{value:e,fieldId:this.fieldId},bubbles:!0,composed:!0}))}typed(e,t){if(this.machine.has(e)){let t=new Set(this.machine);t.delete(e),this.machine=t}this.emit(v(this.texts(),e,t))}committed(e){this.autoOn&&this.canTranslate&&!this.machine.has(e)&&this.requestTranslation(e,!1)}requestTranslation(e=this.currentLanguage,t=!0){let n=this.config(),r=this.texts(),i=r[e];if(!this.canTranslate||!m(i)||this.translating)return;let a=y(n,e,r,this.machine,t);if(!a.length)return;let o=C(r,a);this.translating=!0,this.failed=!1,clearTimeout(this.patience),this.patience=setTimeout(()=>{this.translating=!1},T),this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:n.translateActionId,parameters:b(i,e,a),callback:e=>this.translated(e,o),callbackonly:!0},bubbles:!0,composed:!0}))}translated(e,t){clearTimeout(this.patience),this.translating=!1;let n=x(e);if(!Object.keys(n).length){this.failed=!0;return}let r=S(this.texts(),this.machine,n,t);this.machine=r.machine,r.changed&&this.emit(r.texts)}disconnectedCallback(){clearTimeout(this.patience),super.disconnectedCallback()}inputOf(e,r){let i=this.config(),a=w(e,E()),o=this.label?`${this.label} (${a})`:a,s=this.required&&e===i.languages[0],l=this.invalid&&s,u=t=>this.typed(e,t.target.value),d=()=>this.committed(e);return i.multiline?t`<textarea class="input" rows="3" lang="${e}" .value="${r[e]??``}"
                    aria-label="${o}" placeholder="${c(`multilingualMissing`)}"
                    aria-required="${s?`true`:n}" aria-invalid="${l?`true`:n}"
                    @input=${u} @change=${d}></textarea>`:t`<input class="input" type="text" lang="${e}" .value="${r[e]??``}"
                    aria-label="${o}" placeholder="${c(`multilingualMissing`)}"
                    aria-required="${s?`true`:n}" aria-invalid="${l?`true`:n}"
                    @input=${u} @change=${d}>`}machineMark(e){return this.machine.has(e)?t`<span class="machine" title="${c(`multilingualMachine`)}">auto</span>`:n}renderSwitch(e,n,r){return t`<div class="langs" role="tablist" aria-label="${c(`multilingualLanguage`)}">
            ${e.map(e=>t`<button type="button" role="tab" class="lang"
                    aria-selected="${e===r?`true`:`false`}"
                    data-written="${m(n[e])?`true`:`false`}"
                    title="${w(e,E())}"
                    @click=${()=>{this.language=e}}>${e.toUpperCase()}${this.machine.has(e)?`*`:``}</button>`)}
        </div>`}renderReadOnly(e,n,r){if(this.showAll)return t`<dl class="all">${e.map(e=>t`
                <dt>${w(e,E())}</dt>
                <dd lang="${e}">${n[e]||t`<span class="missing">${c(`multilingualMissing`)}</span>`}</dd>`)}</dl>`;let i=m(n[r])?n[r]:_(n,r);return t`<div class="text" lang="${r}">${i}</div>`}render(){let e=this.config().languages,r=this.texts(),i=this.currentLanguage,a=e.length>1,o=a||this.canTranslate?t`<div class="bar">
            ${a&&!this.showAll?this.renderSwitch(e,r,i):n}
            ${a?t`<button type="button" class="link" aria-pressed="${this.showAll?`true`:`false`}"
                    @click=${()=>{this.showAll=!this.showAll}}>${c(this.showAll?`multilingualShowOne`:`multilingualShowAll`)}</button>`:n}
            ${this.canTranslate?t`
                <button type="button" class="button" ?disabled=${this.translating||!m(r[i])}
                        aria-busy="${this.translating?`true`:n}"
                        title="${s(`multilingualTranslateFrom`,{language:w(i,E())})}"
                        @click=${()=>this.requestTranslation(i,!0)}>${c(this.translating?`multilingualTranslating`:`multilingualTranslate`)}</button>
                <label class="auto"><input type="checkbox" .checked=${this.autoOn}
                        @change=${e=>{this.auto=e.target.checked}}>${c(`multilingualAuto`)}</label>`:n}
        </div>`:n,l=this.failed?t`<div class="error" role="alert">${c(`multilingualTranslateFailed`)}</div>`:n;if(this.readOnly)return t`${o}${this.renderReadOnly(e,r,i)}`;let u=this.showAll?t`<div class="all">${e.map(e=>t`<div class="row">
                    <span class="name">${w(e,E())}${this.machineMark(e)}</span>
                    ${this.inputOf(e,r)}</div>`)}</div>`:t`<div class="row single">${this.inputOf(i,r)}${this.machineMark(i)}</div>`;return t`${o}${u}${l}`}static{this.styles=e`
        :host { display: block; }
        .bar {
            display: flex; align-items: center; flex-wrap: wrap;
            gap: var(--lumo-space-s, 0.5rem); margin-bottom: var(--lumo-space-xs, 0.25rem);
            font-size: var(--lumo-font-size-s, 0.875rem);
        }
        .langs { display: inline-flex; gap: 2px; }
        .lang {
            font: inherit; font-size: var(--lumo-font-size-xs, 0.75rem); font-weight: 600;
            min-width: 2.25rem; min-height: 1.75rem; padding: 0 0.5rem; cursor: pointer;
            color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.6));
            background: var(--lumo-contrast-5pct, rgba(0, 0, 0, 0.04));
            border: 1px solid transparent; border-radius: var(--lumo-border-radius-m, 0.25rem);
        }
        .lang[data-written='false'] { font-style: italic; opacity: 0.75; }
        .lang[aria-selected='true'] {
            color: var(--lumo-primary-text-color, rgb(0, 100, 200));
            background: var(--lumo-primary-color-10pct, rgba(0, 100, 200, 0.1));
            border-color: var(--lumo-primary-color-50pct, rgba(0, 100, 200, 0.5));
        }
        .link, .button {
            font: inherit; cursor: pointer; border: none; border-radius: var(--lumo-border-radius-m, 0.25rem);
            min-height: 1.75rem; padding: 0 0.5rem;
        }
        .link { background: none; color: var(--lumo-primary-text-color, rgb(0, 100, 200)); }
        .button { background: var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.06)); color: var(--lumo-body-text-color, #1a1a1a); }
        .button[disabled] { opacity: 0.5; cursor: default; }
        .auto { display: inline-flex; align-items: center; gap: 0.25rem; color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.6)); }
        .row { display: flex; align-items: center; gap: var(--lumo-space-s, 0.5rem); }
        .all { display: flex; flex-direction: column; gap: var(--lumo-space-xs, 0.25rem); margin: 0; }
        .all .row { align-items: flex-start; }
        .name {
            flex: 0 0 7rem; padding-top: 0.45rem; font-size: var(--lumo-font-size-s, 0.875rem);
            color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.6));
        }
        .input {
            flex: 1 1 auto; min-width: 0; box-sizing: border-box; width: 100%;
            font: inherit; font-size: var(--lumo-font-size-m, 1rem);
            color: var(--lumo-body-text-color, #1a1a1a);
            background: var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.06));
            border: 1px solid transparent; border-radius: var(--lumo-border-radius-m, 0.25rem);
            padding: 0.4rem 0.6rem; min-height: var(--lumo-size-m, 2.25rem);
        }
        textarea.input { resize: vertical; }
        .input:focus { outline: none; border-color: var(--lumo-primary-color-50pct, rgba(0, 100, 200, 0.5)); }
        .input[aria-invalid='true'] { background: var(--lumo-error-color-10pct, rgba(179, 49, 31, 0.1)); }
        .input::placeholder { color: var(--lumo-tertiary-text-color, rgba(0, 0, 0, 0.45)); font-style: italic; }
        .machine {
            font-size: var(--lumo-font-size-xxs, 0.6875rem); text-transform: uppercase; letter-spacing: 0.04em;
            color: var(--lumo-primary-text-color, rgb(0, 100, 200));
            background: var(--lumo-primary-color-10pct, rgba(0, 100, 200, 0.1));
            border-radius: var(--lumo-border-radius-s, 0.125rem); padding: 0 0.3rem; margin-left: 0.3rem;
        }
        dt { font-size: var(--lumo-font-size-s, 0.875rem); color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.6)); }
        dd { margin: 0 0 var(--lumo-space-xs, 0.25rem) 0; white-space: pre-wrap; }
        .text { white-space: pre-wrap; }
        .missing { font-style: italic; color: var(--lumo-tertiary-text-color, rgba(0, 0, 0, 0.45)); }
        .error { color: var(--lumo-error-text-color, rgb(179, 49, 31)); font-size: var(--lumo-font-size-s, 0.875rem); margin-top: 0.25rem; }
    `}};l([a()],D.prototype,`fieldId`,void 0),l([a()],D.prototype,`label`,void 0),l([a({attribute:!1})],D.prototype,`value`,void 0),l([a({attribute:!1})],D.prototype,`fieldAttributes`,void 0),l([a({type:Boolean})],D.prototype,`readOnly`,void 0),l([a({type:Boolean})],D.prototype,`required`,void 0),l([a({type:Boolean})],D.prototype,`invalid`,void 0),l([i()],D.prototype,`language`,void 0),l([i()],D.prototype,`showAll`,void 0),l([i()],D.prototype,`machine`,void 0),l([i()],D.prototype,`auto`,void 0),l([i()],D.prototype,`translating`,void 0),l([i()],D.prototype,`failed`,void 0),D=l([r(`mateu-multilingual-field`)],D);export{D as MateuMultilingualField};