import{B as e,Ci as t,Ei as n,Er as r,F as i,Fr as a,G as o,H as s,Ir as c,K as l,L as u,Nr as d,P as f,R as p,U as m,V as h,Vr as g,W as _,Yn as v,_ as y,ai as b,di as x,fr as S,gr as C,jr as w,q as T,ui as E,v as D,y as O,yi as k,z as A,zr as j}from"./index-r7-WWrRk.js";var M=`_progress-cancel`,N=async e=>{let t=o.find(e);if(!t)return;let n=t.origin??{};try{let t=await g.runAction(n.baseUrl??``,n.route||`_no_route`,``,M,`mateu-task-center`,void 0,n.serverSideType??``,{},{taskId:e},n.initiator??document.body,!0);for(let e of t?.commands??[])f(e,n)}catch{b({text:E(`taskCancelFailed`),variant:`error`},document.body)}},P=e=>{let t=o.find(e);t?.origin?.retry&&(o.dismiss(e),t.origin.retry())},F=(e,t)=>{let n=o.find(e)?.origin?.initiator;if(n?.isConnected)return T(t,n);if(t.route){let e=i();return!e||!r.confirmLeave()?!1:(v(e,t.route),!0)}return console.debug?.(`mateu: the screen that started the task is gone; its action cannot run there`,t.actionId),!1},I=(e,t)=>{if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return null;if(e<60)return E(`taskEtaUnderMinute`,t);if(e<3600){let n=Math.max(1,Math.round(e/60));if(n<60)return x(`taskEtaMinutes`,{n},t)}return x(`taskEtaHours`,{n:Math.max(1,Math.round(e/3600))},t)},L=class extends a{constructor(...e){super(...e),this.tasks=o.state,this.listOpen=!1,this.now=Date.now(),this.announced=new Map}connectedCallback(){super.connectedCallback(),this.unsubscribe=o.subscribe(e=>this.onTasks(e)),this.onTasks(o.state),this.unsubscribeOs=D(()=>this.requestUpdate())}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),this.unsubscribe=void 0,this.unsubscribeOs?.(),this.unsubscribeOs=void 0,clearInterval(this.ticker),this.ticker=void 0,clearTimeout(this.closer),this.releaseTrap()}onTasks(e){this.tasks=e,this.now=Date.now();for(let t of e.entries)this.announceChange(t);let t=p(e).running>0;t&&!this.ticker?this.ticker=setInterval(()=>{this.now=Date.now()},1e3):!t&&this.ticker&&(clearInterval(this.ticker),this.ticker=void 0),this.scheduleAutoClose()}announceChange(e){let t=e.progress.taskId,n=e.progress.state??`running`;if(this.announced.get(t)===n)return;this.announced.set(t,n);let r=e.progress.title||E(`tasks`);w(x(n===`running`?`taskStarted`:n===`done`?`taskFinishedAnnounce`:n===`failed`?`taskFailedAnnounce`:`taskCancelledAnnounce`,{title:r}),{politeness:`polite`})}scheduleAutoClose(){clearTimeout(this.closer);let e=this.tasks.entries.filter(e=>e.progress.blocking&&h(e.progress)&&e.finishedAt!==void 0&&(e.progress.closeAfterSeconds??0)>0).map(e=>e.finishedAt+e.progress.closeAfterSeconds*1e3-Date.now()).filter(e=>e>0);e.length>0&&(this.closer=setTimeout(()=>{this.now=Date.now(),this.scheduleAutoClose()},Math.min(...e)+20))}updated(e){let t=u(this.tasks,this.now),n=this.renderRoot.querySelector(`.modal`);t&&n?this.trappedTask===t.progress.taskId?this.trap?.refresh():(this.releaseTrap(),this.trappedTask=t.progress.taskId,this.trap=C(n)):this.releaseTrap()}releaseTrap(){this.trap?.release(),this.trap=void 0,this.trappedTask=void 0}stateLabel(e){switch(e.progress.state){case`done`:return E(`taskDone`);case`failed`:return E(`taskFailed`);case`cancelled`:return E(`taskCancelled`);default:return E(`taskRunning`)}}renderBar(e){let t=e.progress,n=m(t),r=h(t)&&n===void 0?100:n,i=_(t),a=[t.text,i?x(`taskStepCount`,i):null].filter(Boolean).join(` · `);return j`
            <div class="bar ${r===void 0?`bar--indeterminate`:``} bar--${t.state??`running`}"
                 role="progressbar" aria-label="${t.title||E(`progress`)}"
                 aria-valuemin="0" aria-valuemax="100"
                 aria-valuenow="${r===void 0?c:r}"
                 aria-valuetext="${a||c}">
                <div class="bar-fill" style="${r===void 0?``:`width: ${r}%`}"></div>
            </div>`}renderMeta(t){let n=_(t.progress),r=h(t.progress)?null:I(t.progress.etaSeconds);return j`
            <div class="meta">
                ${n?j`<span>${x(`taskStepCount`,n)}</span>`:c}
                <span>${x(`taskElapsed`,{time:e(A(t,this.now))})}</span>
                ${r?j`<span class="eta">${r}</span>`:c}
                <span class="state state--${t.progress.state??`running`}">${this.stateLabel(t)}</span>
            </div>`}renderButtons(e,t){let n=e.progress,r=n.taskId;return h(n)?j`
            <div class="buttons">
                ${(n.resultActions??[]).map((e,t)=>j`
                    <button class="btn ${t===0||e.style===`primary`?`btn--primary`:``}"
                            @click="${()=>{F(r,e)&&o.dismiss(r)}}">${l(e)}</button>`)}
                ${n.state===`failed`&&n.retryable&&e.origin?.retry?j`
                    <button class="btn btn--primary" @click="${()=>P(r)}">${E(`retry`)}</button>`:c}
                <button class="btn" @click="${()=>o.dismiss(r)}">${E(t?`close`:`dismiss`)}</button>
            </div>`:j`
                <div class="buttons">
                    ${t&&n.backgroundable?j`
                        <button class="btn" @click="${()=>o.moveToBackground(r)}">${E(`taskBackground`)}</button>`:c}
                    ${n.cancellable?j`
                        <button class="btn" @click="${()=>void N(r)}">${E(`cancel`)}</button>`:c}
                </div>`}renderTask(e,t){let n=e.progress;return j`
            <div class="task task--${n.state??`running`}">
                <div class="task-title" id="${t?`mateu-task-title`:c}">${n.title}</div>
                ${n.text?j`<div class="task-text">${n.text}</div>`:c}
                ${n.state===`failed`&&n.error?j`<div class="task-error" role="alert">${n.error}</div>`:c}
                ${this.renderBar(e)}
                ${this.renderMeta(e)}
                ${this.renderButtons(e,t)}
            </div>`}renderModal(e){return j`
            <div class="backdrop"></div>
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mateu-task-title" tabindex="-1">
                ${this.renderTask(e,!0)}
            </div>`}renderList(e){return j`
            <div class="list" role="region" aria-label="${E(`tasks`)}">
                <div class="list-head">
                    <span class="list-title">${E(`tasks`)}</span>
                    ${p(this.tasks).finished>0?j`
                        <button class="link" @click="${()=>o.clearFinished()}">${E(`tasksClearFinished`)}</button>`:c}
                    <button class="icon" aria-label="${E(`close`)}" @click="${()=>{this.listOpen=!1}}">✕</button>
                </div>
                ${e.length===0?j`<div class="empty">${E(`tasksNone`)}</div>`:c}
                ${e.map(e=>this.renderTask(e,!1))}
                ${y()?j`
                    <button class="link os-notify" @click="${()=>void O()}">${E(`osNotificationsEnable`)}</button>`:c}
            </div>`}render(){let e=u(this.tasks,this.now),t=s(this.tasks).filter(t=>t!==e),n=p(this.tasks),r=t.length>0;return j`
            ${e?this.renderModal(e):c}
            ${r?j`
                <div class="dock">
                    ${this.listOpen?this.renderList(t):c}
                    <button class="indicator ${n.failed>0?`indicator--failed`:``}"
                            aria-expanded="${this.listOpen?`true`:`false`}"
                            aria-label="${n.running>0?x(`tasksShow`,{count:n.running}):E(`tasksShowIdle`)}"
                            @click="${()=>{this.listOpen=!this.listOpen}}">
                        <span class="spinner ${n.running>0?`spinner--on`:``}" aria-hidden="true"></span>
                        <span>${n.running>0?x(`tasksRunning`,{count:n.running}):E(`tasks`)}</span>
                    </button>
                </div>`:c}`}static{this.styles=t`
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
        ${S}
    `}};d([k()],L.prototype,`tasks`,void 0),d([k()],L.prototype,`listOpen`,void 0),d([k()],L.prototype,`now`,void 0),L=d([n(`mateu-task-center`)],L);export{L as MateuTaskCenter};