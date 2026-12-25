<<<<<<<< HEAD:frontend/app/intellij-plugin/src/main/resources/visual-editor/assets/mateu-agent-operating-1_H08rw9.js
import{Ai as e,Br as t,E as n,Ei as r,Hr as i,Kr as a,Ni as o,_i as s,_r as c}from"./index-C-Nnx7x_.js";var l=class extends i{constructor(...e){super(...e),this.stopping=!1}async stop(){if(!this.stopping){this.stopping=!0;try{await n()}finally{this.stopping=!1}}}render(){return a`
========
import{Ai as e,E as t,Kr as n,Li as r,Pi as i,Wr as a,Xr as o,xi as s,yr as c}from"./index-B5Ia68xS.js";var l=class extends n{constructor(...e){super(...e),this.stopping=!1}async stop(){if(!this.stopping){this.stopping=!0;try{await t()}finally{this.stopping=!1}}}render(){return o`
>>>>>>>> 9c30e3ab47:frontend/app/intellij-plugin/src/main/resources/visual-editor/assets/mateu-agent-operating-DpLH0QeM.js
            <div class="notice" role="status">
                <span class="dot" aria-hidden="true"></span>
                <span class="text">${s(`agentOperating`)}</span>
                <button class="stop" ?disabled="${this.stopping}" @click="${()=>{this.stop()}}">${s(`agentStop`)}</button>
            </div>`}static{this.styles=i`
        :host {
            position: fixed; left: 50%; transform: translateX(-50%);
            bottom: max(1rem, env(safe-area-inset-bottom)); z-index: 1000;
            max-width: calc(100vw - 2rem);
        }
        .notice {
            display: flex; align-items: center; gap: .6rem;
            padding: .45rem .55rem .45rem .8rem;
            background: var(--lumo-warning-color-10pct, #fff4d6); color: var(--lumo-body-text-color, #1a1a1a);
            border: 1px solid var(--lumo-warning-color-50pct, #e0b84c); border-radius: var(--lumo-border-radius-l, .5rem);
            box-shadow: var(--lumo-box-shadow-s, 0 2px 6px rgba(0, 0, 0, .15));
            font: inherit; font-size: var(--lumo-font-size-s, .875rem);
        }
        .dot { width: .55rem; height: .55rem; border-radius: 50%; background: var(--lumo-warning-color, #c47f00); flex-shrink: 0;
            animation: pulse 1.6s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
        @keyframes pulse { 50% { opacity: .35; } }
        .text { overflow: hidden; text-overflow: ellipsis; }
        .stop {
            font: inherit; font-weight: 600; cursor: pointer; flex-shrink: 0; min-height: 24px;
            color: var(--lumo-body-text-color, #1a1a1a); background: transparent; border: 1px solid var(--lumo-warning-text-color, #8a6a1f);
            border-radius: var(--lumo-border-radius-m, .25rem); padding: .15rem .6rem;
        }
        .stop:hover { background: var(--lumo-contrast-10pct, rgba(0, 0, 0, .06)); }
        ${c}
    `}};a([e()],l.prototype,`stopping`,void 0),l=a([r(`mateu-agent-operating`)],l);