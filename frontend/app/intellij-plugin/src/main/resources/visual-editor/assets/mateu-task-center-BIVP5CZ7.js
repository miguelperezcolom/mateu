import{B as e,Bi as t,C as n,G as r,Gi as i,J as a,K as o,Ki as s,L as c,R as l,S as u,Si as d,U as f,V as p,Vr as m,W as h,X as g,Y as _,Z as v,_i as y,ai as b,bi as x,di as S,ea as C,fi as w,gi as T,ia as E,pr as D,q as O,ri as k,sa as A,x as j}from"./index-D9Nor1BK.js";var M=`_progress-cancel`,N=async n=>{let r=v.find(n);if(!r)return;let a=r.origin??{};try{let t=await d.runAction(a.baseUrl??``,a.route||`_no_route`,``,M,`mateu-task-center`,void 0,a.serverSideType??``,{},{taskId:n},a.initiator??document.body,!0);for(let n of t?.commands??[])e(n,a)}catch{t({text:i(`taskCancelFailed`),variant:`error`},document.body)}},P=e=>{let t=v.find(e);t?.origin?.retry&&(v.dismiss(e),t.origin.retry())},F=(e,t,n)=>{let r=v.find(e)?.origin?.initiator;if(r?.isConnected)return l(t,r);if(t.route){let e=p();return!e||!k.confirmLeave(n)?!1:(D(e,t.route),!0)}return console.debug?.(`mateu: the screen that started the task is gone; its action cannot run there`,t.actionId),!1},I=(e,t)=>{if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return null;if(e<60)return i(`taskEtaUnderMinute`,t);if(e<3600){let n=Math.max(1,Math.round(e/60));if(n<60)return s(`taskEtaMinutes`,{n},t)}return s(`taskEtaHours`,{n:Math.max(1,Math.round(e/3600))},t)},L=class extends T{constructor(...e){super(...e),this.tasks=v.state,this.listOpen=!1,this.now=Date.now(),this.announced=new Map}connectedCallback(){super.connectedCallback(),this.unsubscribe=v.subscribe(e=>this.onTasks(e)),this.onTasks(v.state),this.unsubscribeOs=u(()=>this.requestUpdate())}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),this.unsubscribe=void 0,this.unsubscribeOs?.(),this.unsubscribeOs=void 0,clearInterval(this.ticker),this.ticker=void 0,clearTimeout(this.closer),this.releaseTrap()}onTasks(e){this.tasks=e,this.now=Date.now();for(let t of e.entries)this.announceChange(t);let t=h(e).running>0;t&&!this.ticker?this.ticker=setInterval(()=>{this.now=Date.now()},1e3):!t&&this.ticker&&(clearInterval(this.ticker),this.ticker=void 0),this.scheduleAutoClose()}announceChange(e){let t=e.progress.taskId,n=e.progress.state??`running`;if(this.announced.get(t)===n)return;this.announced.set(t,n);let r=e.progress.title||i(`tasks`);S(s(n===`running`?`taskStarted`:n===`done`?`taskFinishedAnnounce`:n===`failed`?`taskFailedAnnounce`:`taskCancelledAnnounce`,{title:r}),{politeness:`polite`})}scheduleAutoClose(){clearTimeout(this.closer);let e=this.tasks.entries.filter(e=>e.progress.blocking&&O(e.progress)&&e.finishedAt!==void 0&&(e.progress.closeAfterSeconds??0)>0).map(e=>e.finishedAt+e.progress.closeAfterSeconds*1e3-Date.now()).filter(e=>e>0);e.length>0&&(this.closer=setTimeout(()=>{this.now=Date.now(),this.scheduleAutoClose()},Math.min(...e)+20))}updated(e){let t=f(this.tasks,this.now),n=this.renderRoot.querySelector(`.modal`);t&&n?this.trappedTask===t.progress.taskId?this.trap?.refresh():(this.releaseTrap(),this.trappedTask=t.progress.taskId,this.trap=b(n)):this.releaseTrap()}releaseTrap(){this.trap?.release(),this.trap=void 0,this.trappedTask=void 0}stateLabel(e){switch(e.progress.state){case`done`:return i(`taskDone`);case`failed`:return i(`taskFailed`);case`cancelled`:return i(`taskCancelled`);default:return i(`taskRunning`)}}renderBar(e){let t=e.progress,n=_(t),r=O(t)&&n===void 0?100:n,a=g(t),o=[t.text,a?s(`taskStepCount`,a):null].filter(Boolean).join(` · `);return x`
            <div class="bar ${r===void 0?`bar--indeterminate`:``} bar--${t.state??`running`}"
                 role="progressbar" aria-label="${t.title||i(`progress`)}"
                 aria-valuemin="0" aria-valuemax="100"
                 aria-valuenow="${r===void 0?y:r}"
                 aria-valuetext="${o||y}">
                <div class="bar-fill" style="${r===void 0?``:`width: ${r}%`}"></div>
            </div>`}renderMeta(e){let t=g(e.progress),n=O(e.progress)?null:I(e.progress.etaSeconds);return x`
            <div class="meta">
                ${t?x`<span>${s(`taskStepCount`,t)}</span>`:y}
                <span>${s(`taskElapsed`,{time:o(r(e,this.now))})}</span>
                ${n?x`<span class="eta">${n}</span>`:y}
                <span class="state state--${e.progress.state??`running`}">${this.stateLabel(e)}</span>
            </div>`}renderButtons(e,t){let n=e.progress,r=n.taskId;return O(n)?x`
            <div class="buttons">
                ${(n.resultActions??[]).map((e,t)=>x`
                    <button class="btn ${t===0||e.style===`primary`?`btn--primary`:``}"
                            @click="${()=>this.openResult(r,e)}">${c(e)}</button>`)}
                ${n.state===`failed`&&n.retryable&&e.origin?.retry?x`
                    <button class="btn btn--primary" @click="${()=>P(r)}">${i(`retry`)}</button>`:y}
                <button class="btn" @click="${()=>v.dismiss(r)}">${i(t?`close`:`dismiss`)}</button>
            </div>`:x`
                <div class="buttons">
                    ${t&&n.backgroundable?x`
                        <button class="btn" @click="${()=>v.moveToBackground(r)}">${i(`taskBackground`)}</button>`:y}
                    ${n.cancellable?x`
                        <button class="btn" @click="${()=>void N(r)}">${i(`cancel`)}</button>`:y}
                </div>`}openResult(e,t){F(e,t,()=>this.openResult(e,t))&&v.dismiss(e)}renderTask(e,t){let n=e.progress;return x`
            <div class="task task--${n.state??`running`}">
                <div class="task-title" id="${t?`mateu-task-title`:y}">${n.title}</div>
                ${n.text?x`<div class="task-text">${n.text}</div>`:y}
                ${n.state===`failed`&&n.error?x`<div class="task-error" role="alert">${n.error}</div>`:y}
                ${this.renderBar(e)}
                ${this.renderMeta(e)}
                ${this.renderButtons(e,t)}
            </div>`}renderModal(e){return x`
            <div class="backdrop"></div>
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mateu-task-title" tabindex="-1">
                ${this.renderTask(e,!0)}
            </div>`}renderList(e){return x`
            <div class="list" role="region" aria-label="${i(`tasks`)}">
                <div class="list-head">
                    <span class="list-title">${i(`tasks`)}</span>
                    ${h(this.tasks).finished>0?x`
                        <button class="link" @click="${()=>v.clearFinished()}">${i(`tasksClearFinished`)}</button>`:y}
                    <button class="icon" aria-label="${i(`close`)}" @click="${()=>{this.listOpen=!1}}">✕</button>
                </div>
                ${e.length===0?x`<div class="empty">${i(`tasksNone`)}</div>`:y}
                ${e.map(e=>this.renderTask(e,!1))}
                ${j()?x`
                    <button class="link os-notify" @click="${()=>void n()}">${i(`osNotificationsEnable`)}</button>`:y}
            </div>`}render(){let e=f(this.tasks,this.now),t=a(this.tasks).filter(t=>t!==e),n=h(this.tasks),r=t.length>0;return x`
            ${e?this.renderModal(e):y}
            ${r?x`
                <div class="dock">
                    ${this.listOpen?this.renderList(t):y}
                    <button class="indicator ${n.failed>0?`indicator--failed`:``}"
                            aria-expanded="${this.listOpen?`true`:`false`}"
                            aria-label="${n.running>0?s(`tasksShow`,{count:n.running}):i(`tasksShowIdle`)}"
                            @click="${()=>{this.listOpen=!this.listOpen}}">
                        <span class="spinner ${n.running>0?`spinner--on`:``}" aria-hidden="true"></span>
                        <span>${n.running>0?s(`tasksRunning`,{count:n.running}):i(`tasks`)}</span>
                    </button>
                </div>`:y}`}static{this.styles=E`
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
        ${m}
    `}};w([C()],L.prototype,`tasks`,void 0),w([C()],L.prototype,`listOpen`,void 0),w([C()],L.prototype,`now`,void 0),L=w([A(`mateu-task-center`)],L);export{L as MateuTaskCenter};