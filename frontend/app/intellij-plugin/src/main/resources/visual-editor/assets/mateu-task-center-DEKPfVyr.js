import{Ai as e,B as t,G as n,H as r,Hr as i,I as a,K as o,Kr as s,L as c,Li as l,Lr as u,N as d,P as f,Pi as p,Qr as m,Si as h,U as g,V as _,W as v,Wr as y,Xr as b,_ as x,gi as S,nr as C,q as w,qr as T,v as E,wr as D,xi as O,y as k,yr as A,z as j}from"./index-DcORuBK-.js";var M=`_progress-cancel`,N=async e=>{let t=w.find(e);if(!t)return;let n=t.origin??{};try{let t=await m.runAction(n.baseUrl??``,n.route||`_no_route`,``,M,`mateu-task-center`,void 0,n.serverSideType??``,{},{taskId:e},n.initiator??document.body,!0);for(let e of t?.commands??[])a(e,n)}catch{S({text:O(`taskCancelFailed`),variant:`error`},document.body)}},P=e=>{let t=w.find(e);t?.origin?.retry&&(w.dismiss(e),t.origin.retry())},F=(e,t)=>{let n=w.find(e)?.origin?.initiator;if(n?.isConnected)return f(t,n);if(t.route){let e=c();return!e||!u.confirmLeave()?!1:(C(e,t.route),!0)}return console.debug?.(`mateu: the screen that started the task is gone; its action cannot run there`,t.actionId),!1},I=(e,t)=>{if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return null;if(e<60)return O(`taskEtaUnderMinute`,t);if(e<3600){let n=Math.max(1,Math.round(e/60));if(n<60)return h(`taskEtaMinutes`,{n},t)}return h(`taskEtaHours`,{n:Math.max(1,Math.round(e/3600))},t)},L=class extends s{constructor(...e){super(...e),this.tasks=w.state,this.listOpen=!1,this.now=Date.now(),this.announced=new Map}connectedCallback(){super.connectedCallback(),this.unsubscribe=w.subscribe(e=>this.onTasks(e)),this.onTasks(w.state),this.unsubscribeOs=E(()=>this.requestUpdate())}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),this.unsubscribe=void 0,this.unsubscribeOs?.(),this.unsubscribeOs=void 0,clearInterval(this.ticker),this.ticker=void 0,clearTimeout(this.closer),this.releaseTrap()}onTasks(e){this.tasks=e,this.now=Date.now();for(let t of e.entries)this.announceChange(t);let n=t(e).running>0;n&&!this.ticker?this.ticker=setInterval(()=>{this.now=Date.now()},1e3):!n&&this.ticker&&(clearInterval(this.ticker),this.ticker=void 0),this.scheduleAutoClose()}announceChange(e){let t=e.progress.taskId,n=e.progress.state??`running`;if(this.announced.get(t)===n)return;this.announced.set(t,n);let r=e.progress.title||O(`tasks`);i(h(n===`running`?`taskStarted`:n===`done`?`taskFinishedAnnounce`:n===`failed`?`taskFailedAnnounce`:`taskCancelledAnnounce`,{title:r}),{politeness:`polite`})}scheduleAutoClose(){clearTimeout(this.closer);let e=this.tasks.entries.filter(e=>e.progress.blocking&&g(e.progress)&&e.finishedAt!==void 0&&(e.progress.closeAfterSeconds??0)>0).map(e=>e.finishedAt+e.progress.closeAfterSeconds*1e3-Date.now()).filter(e=>e>0);e.length>0&&(this.closer=setTimeout(()=>{this.now=Date.now(),this.scheduleAutoClose()},Math.min(...e)+20))}updated(e){let t=j(this.tasks,this.now),n=this.renderRoot.querySelector(`.modal`);t&&n?this.trappedTask===t.progress.taskId?this.trap?.refresh():(this.releaseTrap(),this.trappedTask=t.progress.taskId,this.trap=D(n)):this.releaseTrap()}releaseTrap(){this.trap?.release(),this.trap=void 0,this.trappedTask=void 0}stateLabel(e){switch(e.progress.state){case`done`:return O(`taskDone`);case`failed`:return O(`taskFailed`);case`cancelled`:return O(`taskCancelled`);default:return O(`taskRunning`)}}renderBar(e){let t=e.progress,r=n(t),i=g(t)&&r===void 0?100:r,a=o(t),s=[t.text,a?h(`taskStepCount`,a):null].filter(Boolean).join(` · `);return b`
            <div class="bar ${i===void 0?`bar--indeterminate`:``} bar--${t.state??`running`}"
                 role="progressbar" aria-label="${t.title||O(`progress`)}"
                 aria-valuemin="0" aria-valuemax="100"
                 aria-valuenow="${i===void 0?T:i}"
                 aria-valuetext="${s||T}">
                <div class="bar-fill" style="${i===void 0?``:`width: ${i}%`}"></div>
            </div>`}renderMeta(e){let t=o(e.progress),n=g(e.progress)?null:I(e.progress.etaSeconds);return b`
            <div class="meta">
                ${t?b`<span>${h(`taskStepCount`,t)}</span>`:T}
                <span>${h(`taskElapsed`,{time:r(_(e,this.now))})}</span>
                ${n?b`<span class="eta">${n}</span>`:T}
                <span class="state state--${e.progress.state??`running`}">${this.stateLabel(e)}</span>
            </div>`}renderButtons(e,t){let n=e.progress,r=n.taskId;return g(n)?b`
            <div class="buttons">
                ${(n.resultActions??[]).map((e,t)=>b`
                    <button class="btn ${t===0||e.style===`primary`?`btn--primary`:``}"
                            @click="${()=>{F(r,e)&&w.dismiss(r)}}">${d(e)}</button>`)}
                ${n.state===`failed`&&n.retryable&&e.origin?.retry?b`
                    <button class="btn btn--primary" @click="${()=>P(r)}">${O(`retry`)}</button>`:T}
                <button class="btn" @click="${()=>w.dismiss(r)}">${O(t?`close`:`dismiss`)}</button>
            </div>`:b`
                <div class="buttons">
                    ${t&&n.backgroundable?b`
                        <button class="btn" @click="${()=>w.moveToBackground(r)}">${O(`taskBackground`)}</button>`:T}
                    ${n.cancellable?b`
                        <button class="btn" @click="${()=>void N(r)}">${O(`cancel`)}</button>`:T}
                </div>`}renderTask(e,t){let n=e.progress;return b`
            <div class="task task--${n.state??`running`}">
                <div class="task-title" id="${t?`mateu-task-title`:T}">${n.title}</div>
                ${n.text?b`<div class="task-text">${n.text}</div>`:T}
                ${n.state===`failed`&&n.error?b`<div class="task-error" role="alert">${n.error}</div>`:T}
                ${this.renderBar(e)}
                ${this.renderMeta(e)}
                ${this.renderButtons(e,t)}
            </div>`}renderModal(e){return b`
            <div class="backdrop"></div>
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mateu-task-title" tabindex="-1">
                ${this.renderTask(e,!0)}
            </div>`}renderList(e){return b`
            <div class="list" role="region" aria-label="${O(`tasks`)}">
                <div class="list-head">
                    <span class="list-title">${O(`tasks`)}</span>
                    ${t(this.tasks).finished>0?b`
                        <button class="link" @click="${()=>w.clearFinished()}">${O(`tasksClearFinished`)}</button>`:T}
                    <button class="icon" aria-label="${O(`close`)}" @click="${()=>{this.listOpen=!1}}">✕</button>
                </div>
                ${e.length===0?b`<div class="empty">${O(`tasksNone`)}</div>`:T}
                ${e.map(e=>this.renderTask(e,!1))}
                ${x()?b`
                    <button class="link os-notify" @click="${()=>void k()}">${O(`osNotificationsEnable`)}</button>`:T}
            </div>`}render(){let e=j(this.tasks,this.now),n=v(this.tasks).filter(t=>t!==e),r=t(this.tasks),i=n.length>0;return b`
            ${e?this.renderModal(e):T}
            ${i?b`
                <div class="dock">
                    ${this.listOpen?this.renderList(n):T}
                    <button class="indicator ${r.failed>0?`indicator--failed`:``}"
                            aria-expanded="${this.listOpen?`true`:`false`}"
                            aria-label="${r.running>0?h(`tasksShow`,{count:r.running}):O(`tasksShowIdle`)}"
                            @click="${()=>{this.listOpen=!this.listOpen}}">
                        <span class="spinner ${r.running>0?`spinner--on`:``}" aria-hidden="true"></span>
                        <span>${r.running>0?h(`tasksRunning`,{count:r.running}):O(`tasks`)}</span>
                    </button>
                </div>`:T}`}static{this.styles=p`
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
        ${A}
    `}};y([e()],L.prototype,`tasks`,void 0),y([e()],L.prototype,`listOpen`,void 0),y([e()],L.prototype,`now`,void 0),L=y([l(`mateu-task-center`)],L);export{L as MateuTaskCenter};