import{$r as e,Ar as t,B as n,C as r,Fi as i,Fr as a,G as o,J as s,Jr as c,K as l,L as u,Pi as d,R as f,S as p,U as m,Ui as h,V as g,W as _,X as v,Xi as y,Y as b,Z as x,ai as S,di as C,ki as w,li as T,oi as E,q as D,qi as O,rr as k,ti as A,x as j}from"./index-Dk_7GdcG.js";var M=`_progress-cancel`,N=async e=>{let t=x.find(e);if(!t)return;let r=t.origin??{};try{let t=await C.runAction(r.baseUrl??``,r.route||`_no_route`,``,M,`mateu-task-center`,void 0,r.serverSideType??``,{},{taskId:e},r.initiator??document.body,!0);for(let e of t?.commands??[])n(e,r)}catch{w({text:d(`taskCancelFailed`),variant:`error`},document.body)}},P=e=>{let t=x.find(e);t?.origin?.retry&&(x.dismiss(e),t.origin.retry())},F=(e,t)=>{let n=x.find(e)?.origin?.initiator;if(n?.isConnected)return f(t,n);if(t.route){let e=g();return!e||!c.confirmLeave()?!1:(k(e,t.route),!0)}return console.debug?.(`mateu: the screen that started the task is gone; its action cannot run there`,t.actionId),!1},I=(e,t)=>{if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return null;if(e<60)return d(`taskEtaUnderMinute`,t);if(e<3600){let n=Math.max(1,Math.round(e/60));if(n<60)return i(`taskEtaMinutes`,{n},t)}return i(`taskEtaHours`,{n:Math.max(1,Math.round(e/3600))},t)},L=class extends S{constructor(...e){super(...e),this.tasks=x.state,this.listOpen=!1,this.now=Date.now(),this.announced=new Map}connectedCallback(){super.connectedCallback(),this.unsubscribe=x.subscribe(e=>this.onTasks(e)),this.onTasks(x.state),this.unsubscribeOs=p(()=>this.requestUpdate())}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),this.unsubscribe=void 0,this.unsubscribeOs?.(),this.unsubscribeOs=void 0,clearInterval(this.ticker),this.ticker=void 0,clearTimeout(this.closer),this.releaseTrap()}onTasks(e){this.tasks=e,this.now=Date.now();for(let t of e.entries)this.announceChange(t);let t=_(e).running>0;t&&!this.ticker?this.ticker=setInterval(()=>{this.now=Date.now()},1e3):!t&&this.ticker&&(clearInterval(this.ticker),this.ticker=void 0),this.scheduleAutoClose()}announceChange(t){let n=t.progress.taskId,r=t.progress.state??`running`;if(this.announced.get(n)===r)return;this.announced.set(n,r);let a=t.progress.title||d(`tasks`);e(i(r===`running`?`taskStarted`:r===`done`?`taskFinishedAnnounce`:r===`failed`?`taskFailedAnnounce`:`taskCancelledAnnounce`,{title:a}),{politeness:`polite`})}scheduleAutoClose(){clearTimeout(this.closer);let e=this.tasks.entries.filter(e=>e.progress.blocking&&D(e.progress)&&e.finishedAt!==void 0&&(e.progress.closeAfterSeconds??0)>0).map(e=>e.finishedAt+e.progress.closeAfterSeconds*1e3-Date.now()).filter(e=>e>0);e.length>0&&(this.closer=setTimeout(()=>{this.now=Date.now(),this.scheduleAutoClose()},Math.min(...e)+20))}updated(e){let t=m(this.tasks,this.now),n=this.renderRoot.querySelector(`.modal`);t&&n?this.trappedTask===t.progress.taskId?this.trap?.refresh():(this.releaseTrap(),this.trappedTask=t.progress.taskId,this.trap=a(n)):this.releaseTrap()}releaseTrap(){this.trap?.release(),this.trap=void 0,this.trappedTask=void 0}stateLabel(e){switch(e.progress.state){case`done`:return d(`taskDone`);case`failed`:return d(`taskFailed`);case`cancelled`:return d(`taskCancelled`);default:return d(`taskRunning`)}}renderBar(e){let t=e.progress,n=b(t),r=D(t)&&n===void 0?100:n,a=v(t),o=[t.text,a?i(`taskStepCount`,a):null].filter(Boolean).join(` · `);return T`
            <div class="bar ${r===void 0?`bar--indeterminate`:``} bar--${t.state??`running`}"
                 role="progressbar" aria-label="${t.title||d(`progress`)}"
                 aria-valuemin="0" aria-valuemax="100"
                 aria-valuenow="${r===void 0?E:r}"
                 aria-valuetext="${o||E}">
                <div class="bar-fill" style="${r===void 0?``:`width: ${r}%`}"></div>
            </div>`}renderMeta(e){let t=v(e.progress),n=D(e.progress)?null:I(e.progress.etaSeconds);return T`
            <div class="meta">
                ${t?T`<span>${i(`taskStepCount`,t)}</span>`:E}
                <span>${i(`taskElapsed`,{time:l(o(e,this.now))})}</span>
                ${n?T`<span class="eta">${n}</span>`:E}
                <span class="state state--${e.progress.state??`running`}">${this.stateLabel(e)}</span>
            </div>`}renderButtons(e,t){let n=e.progress,r=n.taskId;return D(n)?T`
            <div class="buttons">
                ${(n.resultActions??[]).map((e,t)=>T`
                    <button class="btn ${t===0||e.style===`primary`?`btn--primary`:``}"
                            @click="${()=>{F(r,e)&&x.dismiss(r)}}">${u(e)}</button>`)}
                ${n.state===`failed`&&n.retryable&&e.origin?.retry?T`
                    <button class="btn btn--primary" @click="${()=>P(r)}">${d(`retry`)}</button>`:E}
                <button class="btn" @click="${()=>x.dismiss(r)}">${d(t?`close`:`dismiss`)}</button>
            </div>`:T`
                <div class="buttons">
                    ${t&&n.backgroundable?T`
                        <button class="btn" @click="${()=>x.moveToBackground(r)}">${d(`taskBackground`)}</button>`:E}
                    ${n.cancellable?T`
                        <button class="btn" @click="${()=>void N(r)}">${d(`cancel`)}</button>`:E}
                </div>`}renderTask(e,t){let n=e.progress;return T`
            <div class="task task--${n.state??`running`}">
                <div class="task-title" id="${t?`mateu-task-title`:E}">${n.title}</div>
                ${n.text?T`<div class="task-text">${n.text}</div>`:E}
                ${n.state===`failed`&&n.error?T`<div class="task-error" role="alert">${n.error}</div>`:E}
                ${this.renderBar(e)}
                ${this.renderMeta(e)}
                ${this.renderButtons(e,t)}
            </div>`}renderModal(e){return T`
            <div class="backdrop"></div>
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mateu-task-title" tabindex="-1">
                ${this.renderTask(e,!0)}
            </div>`}renderList(e){return T`
            <div class="list" role="region" aria-label="${d(`tasks`)}">
                <div class="list-head">
                    <span class="list-title">${d(`tasks`)}</span>
                    ${_(this.tasks).finished>0?T`
                        <button class="link" @click="${()=>x.clearFinished()}">${d(`tasksClearFinished`)}</button>`:E}
                    <button class="icon" aria-label="${d(`close`)}" @click="${()=>{this.listOpen=!1}}">✕</button>
                </div>
                ${e.length===0?T`<div class="empty">${d(`tasksNone`)}</div>`:E}
                ${e.map(e=>this.renderTask(e,!1))}
                ${j()?T`
                    <button class="link os-notify" @click="${()=>void r()}">${d(`osNotificationsEnable`)}</button>`:E}
            </div>`}render(){let e=m(this.tasks,this.now),t=s(this.tasks).filter(t=>t!==e),n=_(this.tasks),r=t.length>0;return T`
            ${e?this.renderModal(e):E}
            ${r?T`
                <div class="dock">
                    ${this.listOpen?this.renderList(t):E}
                    <button class="indicator ${n.failed>0?`indicator--failed`:``}"
                            aria-expanded="${this.listOpen?`true`:`false`}"
                            aria-label="${n.running>0?i(`tasksShow`,{count:n.running}):d(`tasksShowIdle`)}"
                            @click="${()=>{this.listOpen=!this.listOpen}}">
                        <span class="spinner ${n.running>0?`spinner--on`:``}" aria-hidden="true"></span>
                        <span>${n.running>0?i(`tasksRunning`,{count:n.running}):d(`tasks`)}</span>
                    </button>
                </div>`:E}`}static{this.styles=O`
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
        ${t}
    `}};A([h()],L.prototype,`tasks`,void 0),A([h()],L.prototype,`listOpen`,void 0),A([h()],L.prototype,`now`,void 0),L=A([y(`mateu-task-center`)],L);export{L as MateuTaskCenter};