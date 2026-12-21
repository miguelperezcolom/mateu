import{$r as e,A as t,B as n,Cr as r,Dr as i,F as a,H as o,Hn as s,I as c,L as l,M as u,N as d,Nr as f,Or as p,P as m,R as h,Tr as g,V as _,Yr as v,ci as y,cr as b,ei as x,f as S,fi as C,hi as w,ir as T,jr as E,k as D,m as O,p as k,vr as A,z as j}from"./index-CCamNIx9.js";var M=`_progress-cancel`,N=async t=>{let r=n.find(t);if(!r)return;let i=r.origin??{};try{let e=await f.runAction(i.baseUrl??``,i.route||`_no_route`,``,M,`mateu-task-center`,void 0,i.serverSideType??``,{},{taskId:t},i.initiator??document.body,!0);for(let t of e?.commands??[])D(t,i)}catch{v({text:e(`taskCancelFailed`),variant:`error`},document.body)}},P=e=>{let t=n.find(e);t?.origin?.retry&&(n.dismiss(e),t.origin.retry())},F=(e,r)=>{let i=n.find(e)?.origin?.initiator;if(i?.isConnected)return o(r,i);if(r.route){let e=t();return!e||!A.confirmLeave()?!1:(s(e,r.route),!0)}return console.debug?.(`mateu: the screen that started the task is gone; its action cannot run there`,r.actionId),!1},I=(t,n)=>{if(typeof t!=`number`||!Number.isFinite(t)||t<=0)return null;if(t<60)return e(`taskEtaUnderMinute`,n);if(t<3600){let e=Math.max(1,Math.round(t/60));if(e<60)return x(`taskEtaMinutes`,{n:e},n)}return x(`taskEtaHours`,{n:Math.max(1,Math.round(t/3600))},n)},L=class extends i{constructor(...e){super(...e),this.tasks=n.state,this.listOpen=!1,this.now=Date.now(),this.announced=new Map}connectedCallback(){super.connectedCallback(),this.unsubscribe=n.subscribe(e=>this.onTasks(e)),this.onTasks(n.state),this.unsubscribeOs=k(()=>this.requestUpdate())}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),this.unsubscribe=void 0,this.unsubscribeOs?.(),this.unsubscribeOs=void 0,clearInterval(this.ticker),this.ticker=void 0,clearTimeout(this.closer),this.releaseTrap()}onTasks(e){this.tasks=e,this.now=Date.now();for(let t of e.entries)this.announceChange(t);let t=d(e).running>0;t&&!this.ticker?this.ticker=setInterval(()=>{this.now=Date.now()},1e3):!t&&this.ticker&&(clearInterval(this.ticker),this.ticker=void 0),this.scheduleAutoClose()}announceChange(t){let n=t.progress.taskId,i=t.progress.state??`running`;if(this.announced.get(n)===i)return;this.announced.set(n,i);let a=t.progress.title||e(`tasks`);r(x(i===`running`?`taskStarted`:i===`done`?`taskFinishedAnnounce`:i===`failed`?`taskFailedAnnounce`:`taskCancelledAnnounce`,{title:a}),{politeness:`polite`})}scheduleAutoClose(){clearTimeout(this.closer);let e=this.tasks.entries.filter(e=>e.progress.blocking&&c(e.progress)&&e.finishedAt!==void 0&&(e.progress.closeAfterSeconds??0)>0).map(e=>e.finishedAt+e.progress.closeAfterSeconds*1e3-Date.now()).filter(e=>e>0);e.length>0&&(this.closer=setTimeout(()=>{this.now=Date.now(),this.scheduleAutoClose()},Math.min(...e)+20))}updated(e){let t=u(this.tasks,this.now),n=this.renderRoot.querySelector(`.modal`);t&&n?this.trappedTask===t.progress.taskId?this.trap?.refresh():(this.releaseTrap(),this.trappedTask=t.progress.taskId,this.trap=b(n)):this.releaseTrap()}releaseTrap(){this.trap?.release(),this.trap=void 0,this.trappedTask=void 0}stateLabel(t){switch(t.progress.state){case`done`:return e(`taskDone`);case`failed`:return e(`taskFailed`);case`cancelled`:return e(`taskCancelled`);default:return e(`taskRunning`)}}renderBar(t){let n=t.progress,r=h(n),i=c(n)&&r===void 0?100:r,a=j(n),o=[n.text,a?x(`taskStepCount`,a):null].filter(Boolean).join(` · `);return E`
            <div class="bar ${i===void 0?`bar--indeterminate`:``} bar--${n.state??`running`}"
                 role="progressbar" aria-label="${n.title||e(`progress`)}"
                 aria-valuemin="0" aria-valuemax="100"
                 aria-valuenow="${i===void 0?p:i}"
                 aria-valuetext="${o||p}">
                <div class="bar-fill" style="${i===void 0?``:`width: ${i}%`}"></div>
            </div>`}renderMeta(e){let t=j(e.progress),n=c(e.progress)?null:I(e.progress.etaSeconds);return E`
            <div class="meta">
                ${t?E`<span>${x(`taskStepCount`,t)}</span>`:p}
                <span>${x(`taskElapsed`,{time:a(m(e,this.now))})}</span>
                ${n?E`<span class="eta">${n}</span>`:p}
                <span class="state state--${e.progress.state??`running`}">${this.stateLabel(e)}</span>
            </div>`}renderButtons(t,r){let i=t.progress,a=i.taskId;return c(i)?E`
            <div class="buttons">
                ${(i.resultActions??[]).map((e,t)=>E`
                    <button class="btn ${t===0||e.style===`primary`?`btn--primary`:``}"
                            @click="${()=>{F(a,e)&&n.dismiss(a)}}">${_(e)}</button>`)}
                ${i.state===`failed`&&i.retryable&&t.origin?.retry?E`
                    <button class="btn btn--primary" @click="${()=>P(a)}">${e(`retry`)}</button>`:p}
                <button class="btn" @click="${()=>n.dismiss(a)}">${e(r?`close`:`dismiss`)}</button>
            </div>`:E`
                <div class="buttons">
                    ${r&&i.backgroundable?E`
                        <button class="btn" @click="${()=>n.moveToBackground(a)}">${e(`taskBackground`)}</button>`:p}
                    ${i.cancellable?E`
                        <button class="btn" @click="${()=>void N(a)}">${e(`cancel`)}</button>`:p}
                </div>`}renderTask(e,t){let n=e.progress;return E`
            <div class="task task--${n.state??`running`}">
                <div class="task-title" id="${t?`mateu-task-title`:p}">${n.title}</div>
                ${n.text?E`<div class="task-text">${n.text}</div>`:p}
                ${n.state===`failed`&&n.error?E`<div class="task-error" role="alert">${n.error}</div>`:p}
                ${this.renderBar(e)}
                ${this.renderMeta(e)}
                ${this.renderButtons(e,t)}
            </div>`}renderModal(e){return E`
            <div class="backdrop"></div>
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mateu-task-title" tabindex="-1">
                ${this.renderTask(e,!0)}
            </div>`}renderList(t){return E`
            <div class="list" role="region" aria-label="${e(`tasks`)}">
                <div class="list-head">
                    <span class="list-title">${e(`tasks`)}</span>
                    ${d(this.tasks).finished>0?E`
                        <button class="link" @click="${()=>n.clearFinished()}">${e(`tasksClearFinished`)}</button>`:p}
                    <button class="icon" aria-label="${e(`close`)}" @click="${()=>{this.listOpen=!1}}">✕</button>
                </div>
                ${t.length===0?E`<div class="empty">${e(`tasksNone`)}</div>`:p}
                ${t.map(e=>this.renderTask(e,!1))}
                ${S()?E`
                    <button class="link os-notify" @click="${()=>void O()}">${e(`osNotificationsEnable`)}</button>`:p}
            </div>`}render(){let t=u(this.tasks,this.now),n=l(this.tasks).filter(e=>e!==t),r=d(this.tasks),i=n.length>0;return E`
            ${t?this.renderModal(t):p}
            ${i?E`
                <div class="dock">
                    ${this.listOpen?this.renderList(n):p}
                    <button class="indicator ${r.failed>0?`indicator--failed`:``}"
                            aria-expanded="${this.listOpen?`true`:`false`}"
                            aria-label="${r.running>0?x(`tasksShow`,{count:r.running}):e(`tasksShowIdle`)}"
                            @click="${()=>{this.listOpen=!this.listOpen}}">
                        <span class="spinner ${r.running>0?`spinner--on`:``}" aria-hidden="true"></span>
                        <span>${r.running>0?x(`tasksRunning`,{count:r.running}):e(`tasks`)}</span>
                    </button>
                </div>`:p}`}static{this.styles=C`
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
        ${T}
    `}};g([y()],L.prototype,`tasks`,void 0),g([y()],L.prototype,`listOpen`,void 0),g([y()],L.prototype,`now`,void 0),L=g([w(`mateu-task-center`)],L);export{L as MateuTaskCenter};