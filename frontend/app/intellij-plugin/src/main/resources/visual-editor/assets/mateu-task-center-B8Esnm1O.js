import{B as e,Cr as t,F as n,G as r,Gr as i,H as a,Ii as o,Ir as s,K as c,Kr as l,L as u,Ni as d,P as f,R as p,U as m,Ur as h,V as g,Vr as _,W as v,Yr as y,Zr as b,_ as x,bi as S,hi as C,ki as w,q as T,tr as E,v as D,vr as O,xi as k,y as A,z as j}from"./index-B6bwQ-Ag.js";var M=`_progress-cancel`,N=async e=>{let t=r.find(e);if(!t)return;let n=t.origin??{};try{let t=await b.runAction(n.baseUrl??``,n.route||`_no_route`,``,M,`mateu-task-center`,void 0,n.serverSideType??``,{},{taskId:e},n.initiator??document.body,!0);for(let e of t?.commands??[])f(e,n)}catch{C({text:S(`taskCancelFailed`),variant:`error`},document.body)}},P=e=>{let t=r.find(e);t?.origin?.retry&&(r.dismiss(e),t.origin.retry())},F=(e,t)=>{let i=r.find(e)?.origin?.initiator;if(i?.isConnected)return T(t,i);if(t.route){let e=n();return!e||!s.confirmLeave()?!1:(E(e,t.route),!0)}return console.debug?.(`mateu: the screen that started the task is gone; its action cannot run there`,t.actionId),!1},I=(e,t)=>{if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return null;if(e<60)return S(`taskEtaUnderMinute`,t);if(e<3600){let n=Math.max(1,Math.round(e/60));if(n<60)return k(`taskEtaMinutes`,{n},t)}return k(`taskEtaHours`,{n:Math.max(1,Math.round(e/3600))},t)},L=class extends i{constructor(...e){super(...e),this.tasks=r.state,this.listOpen=!1,this.now=Date.now(),this.announced=new Map}connectedCallback(){super.connectedCallback(),this.unsubscribe=r.subscribe(e=>this.onTasks(e)),this.onTasks(r.state),this.unsubscribeOs=D(()=>this.requestUpdate())}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),this.unsubscribe=void 0,this.unsubscribeOs?.(),this.unsubscribeOs=void 0,clearInterval(this.ticker),this.ticker=void 0,clearTimeout(this.closer),this.releaseTrap()}onTasks(e){this.tasks=e,this.now=Date.now();for(let t of e.entries)this.announceChange(t);let t=p(e).running>0;t&&!this.ticker?this.ticker=setInterval(()=>{this.now=Date.now()},1e3):!t&&this.ticker&&(clearInterval(this.ticker),this.ticker=void 0),this.scheduleAutoClose()}announceChange(e){let t=e.progress.taskId,n=e.progress.state??`running`;if(this.announced.get(t)===n)return;this.announced.set(t,n);let r=e.progress.title||S(`tasks`);_(k(n===`running`?`taskStarted`:n===`done`?`taskFinishedAnnounce`:n===`failed`?`taskFailedAnnounce`:`taskCancelledAnnounce`,{title:r}),{politeness:`polite`})}scheduleAutoClose(){clearTimeout(this.closer);let e=this.tasks.entries.filter(e=>e.progress.blocking&&g(e.progress)&&e.finishedAt!==void 0&&(e.progress.closeAfterSeconds??0)>0).map(e=>e.finishedAt+e.progress.closeAfterSeconds*1e3-Date.now()).filter(e=>e>0);e.length>0&&(this.closer=setTimeout(()=>{this.now=Date.now(),this.scheduleAutoClose()},Math.min(...e)+20))}updated(e){let n=u(this.tasks,this.now),r=this.renderRoot.querySelector(`.modal`);n&&r?this.trappedTask===n.progress.taskId?this.trap?.refresh():(this.releaseTrap(),this.trappedTask=n.progress.taskId,this.trap=t(r)):this.releaseTrap()}releaseTrap(){this.trap?.release(),this.trap=void 0,this.trappedTask=void 0}stateLabel(e){switch(e.progress.state){case`done`:return S(`taskDone`);case`failed`:return S(`taskFailed`);case`cancelled`:return S(`taskCancelled`);default:return S(`taskRunning`)}}renderBar(e){let t=e.progress,n=m(t),r=g(t)&&n===void 0?100:n,i=v(t),a=[t.text,i?k(`taskStepCount`,i):null].filter(Boolean).join(` · `);return y`
            <div class="bar ${r===void 0?`bar--indeterminate`:``} bar--${t.state??`running`}"
                 role="progressbar" aria-label="${t.title||S(`progress`)}"
                 aria-valuemin="0" aria-valuemax="100"
                 aria-valuenow="${r===void 0?l:r}"
                 aria-valuetext="${a||l}">
                <div class="bar-fill" style="${r===void 0?``:`width: ${r}%`}"></div>
            </div>`}renderMeta(t){let n=v(t.progress),r=g(t.progress)?null:I(t.progress.etaSeconds);return y`
            <div class="meta">
                ${n?y`<span>${k(`taskStepCount`,n)}</span>`:l}
                <span>${k(`taskElapsed`,{time:e(j(t,this.now))})}</span>
                ${r?y`<span class="eta">${r}</span>`:l}
                <span class="state state--${t.progress.state??`running`}">${this.stateLabel(t)}</span>
            </div>`}renderButtons(e,t){let n=e.progress,i=n.taskId;return g(n)?y`
            <div class="buttons">
                ${(n.resultActions??[]).map((e,t)=>y`
                    <button class="btn ${t===0||e.style===`primary`?`btn--primary`:``}"
                            @click="${()=>{F(i,e)&&r.dismiss(i)}}">${c(e)}</button>`)}
                ${n.state===`failed`&&n.retryable&&e.origin?.retry?y`
                    <button class="btn btn--primary" @click="${()=>P(i)}">${S(`retry`)}</button>`:l}
                <button class="btn" @click="${()=>r.dismiss(i)}">${S(t?`close`:`dismiss`)}</button>
            </div>`:y`
                <div class="buttons">
                    ${t&&n.backgroundable?y`
                        <button class="btn" @click="${()=>r.moveToBackground(i)}">${S(`taskBackground`)}</button>`:l}
                    ${n.cancellable?y`
                        <button class="btn" @click="${()=>void N(i)}">${S(`cancel`)}</button>`:l}
                </div>`}renderTask(e,t){let n=e.progress;return y`
            <div class="task task--${n.state??`running`}">
                <div class="task-title" id="${t?`mateu-task-title`:l}">${n.title}</div>
                ${n.text?y`<div class="task-text">${n.text}</div>`:l}
                ${n.state===`failed`&&n.error?y`<div class="task-error" role="alert">${n.error}</div>`:l}
                ${this.renderBar(e)}
                ${this.renderMeta(e)}
                ${this.renderButtons(e,t)}
            </div>`}renderModal(e){return y`
            <div class="backdrop"></div>
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mateu-task-title" tabindex="-1">
                ${this.renderTask(e,!0)}
            </div>`}renderList(e){return y`
            <div class="list" role="region" aria-label="${S(`tasks`)}">
                <div class="list-head">
                    <span class="list-title">${S(`tasks`)}</span>
                    ${p(this.tasks).finished>0?y`
                        <button class="link" @click="${()=>r.clearFinished()}">${S(`tasksClearFinished`)}</button>`:l}
                    <button class="icon" aria-label="${S(`close`)}" @click="${()=>{this.listOpen=!1}}">✕</button>
                </div>
                ${e.length===0?y`<div class="empty">${S(`tasksNone`)}</div>`:l}
                ${e.map(e=>this.renderTask(e,!1))}
                ${x()?y`
                    <button class="link os-notify" @click="${()=>void A()}">${S(`osNotificationsEnable`)}</button>`:l}
            </div>`}render(){let e=u(this.tasks,this.now),t=a(this.tasks).filter(t=>t!==e),n=p(this.tasks),r=t.length>0;return y`
            ${e?this.renderModal(e):l}
            ${r?y`
                <div class="dock">
                    ${this.listOpen?this.renderList(t):l}
                    <button class="indicator ${n.failed>0?`indicator--failed`:``}"
                            aria-expanded="${this.listOpen?`true`:`false`}"
                            aria-label="${n.running>0?k(`tasksShow`,{count:n.running}):S(`tasksShowIdle`)}"
                            @click="${()=>{this.listOpen=!this.listOpen}}">
                        <span class="spinner ${n.running>0?`spinner--on`:``}" aria-hidden="true"></span>
                        <span>${n.running>0?k(`tasksRunning`,{count:n.running}):S(`tasks`)}</span>
                    </button>
                </div>`:l}`}static{this.styles=d`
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
        ${O}
    `}};h([w()],L.prototype,`tasks`,void 0),h([w()],L.prototype,`listOpen`,void 0),h([w()],L.prototype,`now`,void 0),L=h([o(`mateu-task-center`)],L);export{L as MateuTaskCenter};