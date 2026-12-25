import{$r as e,B as t,Bi as n,C as r,Cr as i,Di as a,G as o,Ii as s,J as c,Jr as l,K as u,Kr as d,L as f,Oi as p,Or as m,Qr as h,R as g,S as _,Si as v,U as y,Ui as b,V as x,Vr as S,W as C,X as w,Y as T,Z as E,ii as D,ni as O,or as k,q as A,x as j}from"./index-Cr7VbCTS.js";var M=`_progress-cancel`,N=async e=>{let n=E.find(e);if(!n)return;let r=n.origin??{};try{let n=await D.runAction(r.baseUrl??``,r.route||`_no_route`,``,M,`mateu-task-center`,void 0,r.serverSideType??``,{},{taskId:e},r.initiator??document.body,!0);for(let e of n?.commands??[])t(e,r)}catch{v({text:a(`taskCancelFailed`),variant:`error`},document.body)}},P=e=>{let t=E.find(e);t?.origin?.retry&&(E.dismiss(e),t.origin.retry())},F=(e,t)=>{let n=E.find(e)?.origin?.initiator;if(n?.isConnected)return g(t,n);if(t.route){let e=x();return!e||!S.confirmLeave()?!1:(k(e,t.route),!0)}return console.debug?.(`mateu: the screen that started the task is gone; its action cannot run there`,t.actionId),!1},I=(e,t)=>{if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return null;if(e<60)return a(`taskEtaUnderMinute`,t);if(e<3600){let n=Math.max(1,Math.round(e/60));if(n<60)return p(`taskEtaMinutes`,{n},t)}return p(`taskEtaHours`,{n:Math.max(1,Math.round(e/3600))},t)},L=class extends h{constructor(...e){super(...e),this.tasks=E.state,this.listOpen=!1,this.now=Date.now(),this.announced=new Map}connectedCallback(){super.connectedCallback(),this.unsubscribe=E.subscribe(e=>this.onTasks(e)),this.onTasks(E.state),this.unsubscribeOs=_(()=>this.requestUpdate())}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),this.unsubscribe=void 0,this.unsubscribeOs?.(),this.unsubscribeOs=void 0,clearInterval(this.ticker),this.ticker=void 0,clearTimeout(this.closer),this.releaseTrap()}onTasks(e){this.tasks=e,this.now=Date.now();for(let t of e.entries)this.announceChange(t);let t=C(e).running>0;t&&!this.ticker?this.ticker=setInterval(()=>{this.now=Date.now()},1e3):!t&&this.ticker&&(clearInterval(this.ticker),this.ticker=void 0),this.scheduleAutoClose()}announceChange(e){let t=e.progress.taskId,n=e.progress.state??`running`;if(this.announced.get(t)===n)return;this.announced.set(t,n);let r=e.progress.title||a(`tasks`);d(p(n===`running`?`taskStarted`:n===`done`?`taskFinishedAnnounce`:n===`failed`?`taskFailedAnnounce`:`taskCancelledAnnounce`,{title:r}),{politeness:`polite`})}scheduleAutoClose(){clearTimeout(this.closer);let e=this.tasks.entries.filter(e=>e.progress.blocking&&A(e.progress)&&e.finishedAt!==void 0&&(e.progress.closeAfterSeconds??0)>0).map(e=>e.finishedAt+e.progress.closeAfterSeconds*1e3-Date.now()).filter(e=>e>0);e.length>0&&(this.closer=setTimeout(()=>{this.now=Date.now(),this.scheduleAutoClose()},Math.min(...e)+20))}updated(e){let t=y(this.tasks,this.now),n=this.renderRoot.querySelector(`.modal`);t&&n?this.trappedTask===t.progress.taskId?this.trap?.refresh():(this.releaseTrap(),this.trappedTask=t.progress.taskId,this.trap=m(n)):this.releaseTrap()}releaseTrap(){this.trap?.release(),this.trap=void 0,this.trappedTask=void 0}stateLabel(e){switch(e.progress.state){case`done`:return a(`taskDone`);case`failed`:return a(`taskFailed`);case`cancelled`:return a(`taskCancelled`);default:return a(`taskRunning`)}}renderBar(t){let n=t.progress,r=T(n),i=A(n)&&r===void 0?100:r,o=w(n),s=[n.text,o?p(`taskStepCount`,o):null].filter(Boolean).join(` · `);return O`
            <div class="bar ${i===void 0?`bar--indeterminate`:``} bar--${n.state??`running`}"
                 role="progressbar" aria-label="${n.title||a(`progress`)}"
                 aria-valuemin="0" aria-valuemax="100"
                 aria-valuenow="${i===void 0?e:i}"
                 aria-valuetext="${s||e}">
                <div class="bar-fill" style="${i===void 0?``:`width: ${i}%`}"></div>
            </div>`}renderMeta(t){let n=w(t.progress),r=A(t.progress)?null:I(t.progress.etaSeconds);return O`
            <div class="meta">
                ${n?O`<span>${p(`taskStepCount`,n)}</span>`:e}
                <span>${p(`taskElapsed`,{time:u(o(t,this.now))})}</span>
                ${r?O`<span class="eta">${r}</span>`:e}
                <span class="state state--${t.progress.state??`running`}">${this.stateLabel(t)}</span>
            </div>`}renderButtons(t,n){let r=t.progress,i=r.taskId;return A(r)?O`
            <div class="buttons">
                ${(r.resultActions??[]).map((e,t)=>O`
                    <button class="btn ${t===0||e.style===`primary`?`btn--primary`:``}"
                            @click="${()=>{F(i,e)&&E.dismiss(i)}}">${f(e)}</button>`)}
                ${r.state===`failed`&&r.retryable&&t.origin?.retry?O`
                    <button class="btn btn--primary" @click="${()=>P(i)}">${a(`retry`)}</button>`:e}
                <button class="btn" @click="${()=>E.dismiss(i)}">${a(n?`close`:`dismiss`)}</button>
            </div>`:O`
                <div class="buttons">
                    ${n&&r.backgroundable?O`
                        <button class="btn" @click="${()=>E.moveToBackground(i)}">${a(`taskBackground`)}</button>`:e}
                    ${r.cancellable?O`
                        <button class="btn" @click="${()=>void N(i)}">${a(`cancel`)}</button>`:e}
                </div>`}renderTask(t,n){let r=t.progress;return O`
            <div class="task task--${r.state??`running`}">
                <div class="task-title" id="${n?`mateu-task-title`:e}">${r.title}</div>
                ${r.text?O`<div class="task-text">${r.text}</div>`:e}
                ${r.state===`failed`&&r.error?O`<div class="task-error" role="alert">${r.error}</div>`:e}
                ${this.renderBar(t)}
                ${this.renderMeta(t)}
                ${this.renderButtons(t,n)}
            </div>`}renderModal(e){return O`
            <div class="backdrop"></div>
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mateu-task-title" tabindex="-1">
                ${this.renderTask(e,!0)}
            </div>`}renderList(t){return O`
            <div class="list" role="region" aria-label="${a(`tasks`)}">
                <div class="list-head">
                    <span class="list-title">${a(`tasks`)}</span>
                    ${C(this.tasks).finished>0?O`
                        <button class="link" @click="${()=>E.clearFinished()}">${a(`tasksClearFinished`)}</button>`:e}
                    <button class="icon" aria-label="${a(`close`)}" @click="${()=>{this.listOpen=!1}}">✕</button>
                </div>
                ${t.length===0?O`<div class="empty">${a(`tasksNone`)}</div>`:e}
                ${t.map(e=>this.renderTask(e,!1))}
                ${j()?O`
                    <button class="link os-notify" @click="${()=>void r()}">${a(`osNotificationsEnable`)}</button>`:e}
            </div>`}render(){let t=y(this.tasks,this.now),n=c(this.tasks).filter(e=>e!==t),r=C(this.tasks),i=n.length>0;return O`
            ${t?this.renderModal(t):e}
            ${i?O`
                <div class="dock">
                    ${this.listOpen?this.renderList(n):e}
                    <button class="indicator ${r.failed>0?`indicator--failed`:``}"
                            aria-expanded="${this.listOpen?`true`:`false`}"
                            aria-label="${r.running>0?p(`tasksShow`,{count:r.running}):a(`tasksShowIdle`)}"
                            @click="${()=>{this.listOpen=!this.listOpen}}">
                        <span class="spinner ${r.running>0?`spinner--on`:``}" aria-hidden="true"></span>
                        <span>${r.running>0?p(`tasksRunning`,{count:r.running}):a(`tasks`)}</span>
                    </button>
                </div>`:e}`}static{this.styles=n`
        :host { position: static; }
        .backdrop {
            position: fixed; inset: 0; z-index: 1900;
            background: var(--lumo-shade-20pct, rgba(0, 0, 0, 0.25));
        }
        .modal {
            position: fixed; z-index: 1901; top: 50%; left: 50%; transform: translate(-50%, -50%);
            width: min(28rem, calc(100vw - 2rem)); box-sizing: border-box;
            padding: var(--lumo-space-l, 1.5rem);
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
            border-radius: var(--lumo-border-radius-l, 8px);
            box-shadow: var(--lumo-box-shadow-l, 0 8px 32px rgba(0, 0, 0, 0.25));
            outline: none;
        }
        .modal .task-title { font-size: var(--lumo-font-size-l, 1.125rem); }
        .dock {
            position: fixed; z-index: 940;
            left: var(--lumo-space-m, 1rem); bottom: var(--lumo-space-m, 1rem);
            display: flex; flex-direction: column; align-items: flex-start; gap: var(--lumo-space-s, 0.5rem);
        }
        .indicator {
            display: inline-flex; align-items: center; gap: 0.5rem;
            font: inherit; font-size: var(--lumo-font-size-s, 0.875rem);
            padding: 0.45rem 0.85rem; border-radius: 999px; cursor: pointer;
            border: 1px solid var(--lumo-contrast-20pct, rgba(0, 0, 0, 0.15));
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
            box-shadow: var(--lumo-box-shadow-s, 0 2px 8px rgba(0, 0, 0, 0.15));
        }
        .indicator--failed { border-color: var(--lumo-error-color, #c62828); }
        .spinner {
            width: 0.85rem; height: 0.85rem; border-radius: 50%;
            border: 2px solid var(--lumo-contrast-20pct, rgba(0, 0, 0, 0.15));
        }
        .spinner--on {
            border-top-color: var(--lumo-primary-color, #1565c0);
            animation: spin 0.9s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        .list {
            width: min(24rem, calc(100vw - 2rem)); max-height: min(28rem, 70vh); overflow-y: auto;
            box-sizing: border-box; padding: var(--lumo-space-s, 0.5rem) var(--lumo-space-m, 1rem);
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
            border: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.1));
            border-radius: var(--lumo-border-radius-l, 8px);
            box-shadow: var(--lumo-box-shadow-m, 0 4px 16px rgba(0, 0, 0, 0.2));
        }
        .list-head { display: flex; align-items: center; gap: 0.5rem; padding: 0.25rem 0; }
        .list-title { flex: 1; font-weight: 600; }
        .list .task { border-top: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.08)); padding: 0.6rem 0; }
        .empty { padding: 0.75rem 0; color: var(--lumo-secondary-text-color, #5f6b7a); }
        .task { display: flex; flex-direction: column; gap: 0.35rem; }
        .task-title { font-weight: 600; }
        .task-text { font-size: var(--lumo-font-size-s, 0.875rem); }
        .task-error { font-size: var(--lumo-font-size-s, 0.875rem); color: var(--lumo-error-text-color, #c62828); }
        .bar {
            position: relative; height: 0.4rem; overflow: hidden; border-radius: 999px;
            background: var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.08));
        }
        .bar-fill {
            height: 100%; width: 0; border-radius: inherit;
            background: var(--lumo-primary-color, #1565c0); transition: width 0.3s ease;
        }
        .bar--done .bar-fill { background: var(--lumo-success-color, #2e7d32); }
        .bar--failed .bar-fill { background: var(--lumo-error-color, #c62828); }
        .bar--cancelled .bar-fill { background: var(--lumo-contrast-50pct, #888); }
        .bar--indeterminate .bar-fill { width: 35%; animation: slide 1.4s ease-in-out infinite; }
        @keyframes slide { 0% { transform: translateX(-100%); } 100% { transform: translateX(300%); } }
        @media (prefers-reduced-motion: reduce) {
            .bar--indeterminate .bar-fill, .spinner--on { animation: none; }
        }
        .meta {
            display: flex; flex-wrap: wrap; gap: 0.75rem;
            font-size: var(--lumo-font-size-xs, 0.75rem); color: var(--lumo-secondary-text-color, #5f6b7a);
        }
        .state { margin-left: auto; }
        .state--failed { color: var(--lumo-error-text-color, #c62828); }
        .state--done { color: var(--lumo-success-text-color, #2e7d32); }
        .buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.5rem; margin-top: 0.25rem; }
        .btn, .link, .icon {
            font: inherit; font-size: var(--lumo-font-size-s, 0.875rem); cursor: pointer;
            border-radius: var(--lumo-border-radius-m, 4px);
        }
        .btn {
            padding: 0.3rem 0.8rem; background: transparent;
            color: var(--lumo-primary-text-color, #1565c0);
            border: 1px solid var(--lumo-contrast-20pct, rgba(0, 0, 0, 0.2));
        }
        .btn--primary {
            background: var(--lumo-primary-color, #1565c0); color: var(--lumo-primary-contrast-color, #fff);
            border-color: transparent;
        }
        .link { background: none; border: none; color: var(--lumo-primary-text-color, #1565c0); padding: 0.2rem; }
        .icon { background: none; border: none; color: inherit; padding: 0.2rem 0.4rem; }
        ${i}
    `}};l([s()],L.prototype,`tasks`,void 0),l([s()],L.prototype,`listOpen`,void 0),l([s()],L.prototype,`now`,void 0),L=l([b(`mateu-task-center`)],L);export{L as MateuTaskCenter};