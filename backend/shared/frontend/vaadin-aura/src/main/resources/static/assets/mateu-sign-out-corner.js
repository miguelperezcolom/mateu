
import{N as e,O as t,T as n,c as r,o as i,w as a}from"./vendor-lit.js";import{r as o}from"./chromeTexts.js";import{t as s}from"./dirtyGuard.js";import{A as c,h as l,j as u,k as d,m as f,vt as p}from"./mateu-vaadin-aura.js";var m,h=class extends a{static{m=this}constructor(...e){super(...e),this.shown=!1,this.signOut=()=>{s.confirmLeave(this.signOut)&&f()}}static{this.SETTLE_MS=1500}connectedCallback(){super.connectedCallback(),this.unsubscribe=c(()=>this.decide()),this.decide()}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),clearTimeout(this.timer)}decide(){clearTimeout(this.timer),u(l(),d())?this.timer=setTimeout(()=>{this.shown=u(l(),d())},m.SETTLE_MS):this.shown=!1}static{this.styles=e`
        :host { position: fixed; left: 1rem; bottom: 1rem; z-index: 1000; }
        button {
            font: inherit;
            font-size: var(--lumo-font-size-s, 0.875rem);
            color: var(--lumo-body-text-color, #1f2a37);
            background: var(--lumo-base-color, #fff);
            border: 1px solid var(--lumo-contrast-20pct, rgba(0, 0, 0, 0.2));
            border-radius: var(--lumo-border-radius-l, 0.75rem);
            padding: 0.4rem 0.9rem;
            min-height: 2.25rem;
            cursor: pointer;
            box-shadow: var(--lumo-box-shadow-xs, 0 1px 3px rgba(0, 0, 0, 0.12));
        }
        button:hover { background: var(--lumo-contrast-5pct, rgba(0, 0, 0, 0.05)); }
        button:focus-visible { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: 2px; }
    `}render(){return this.shown?t`<button class="mateu-sign-out" @click="${this.signOut}">${o(`signOut`)}</button>`:n}};p([i()],h.prototype,`shown`,void 0),h=m=p([r(`mateu-sign-out-corner`)],h);var g=null,_=()=>{g?.isConnected||(g=document.createElement(`mateu-sign-out-corner`),document.body.appendChild(g))};export{_ as mountSignOutCorner};