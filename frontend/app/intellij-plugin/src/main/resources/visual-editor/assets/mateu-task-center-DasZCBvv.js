import{A as e,B as t,Bn as n,Cr as r,Er as i,F as a,H as o,I as s,L as c,M as l,N as u,P as d,Qr as f,R as p,Tr as m,V as h,Zr as g,f as _,gr as v,jr as y,k as b,kr as x,m as S,nr as C,oi as w,or as T,p as E,pi as D,qr as O,ui as k,xr as A,z as j}from"./index-BG9x4msQ.js";var M=`_progress-cancel`,N=async e=>{let n=t.find(e);if(!n)return;let r=n.origin??{};try{let t=await y.runAction(r.baseUrl??``,r.route||`_no_route`,``,M,`mateu-task-center`,void 0,r.serverSideType??``,{},{taskId:e},r.initiator??document.body,!0);for(let e of t?.commands??[])b(e,r)}catch{O({text:g(`taskCancelFailed`),variant:`error`},document.body)}},P=e=>{let n=t.find(e);n?.origin?.retry&&(t.dismiss(e),n.origin.retry())},F=(r,i)=>{let a=t.find(r)?.origin?.initiator;if(a?.isConnected)return o(i,a);if(i.route){let t=e();return!t||!v.confirmLeave()?!1:(n(t,i.route),!0)}return console.debug?.(`mateu: the screen that started the task is gone; its action cannot run there`,i.actionId),!1},I=(e,t)=>{if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return null;if(e<60)return g(`taskEtaUnderMinute`,t);if(e<3600){let n=Math.max(1,Math.round(e/60));if(n<60)return f(`taskEtaMinutes`,{n},t)}return f(`taskEtaHours`,{n:Math.max(1,Math.round(e/3600))},t)},L=class extends m{constructor(...e){super(...e),this.tasks=t.state,this.listOpen=!1,this.now=Date.now(),this.announced=new Map}connectedCallback(){super.connectedCallback(),this.unsubscribe=t.subscribe(e=>this.onTasks(e)),this.onTasks(t.state),this.unsubscribeOs=E(()=>this.requestUpdate())}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),this.unsubscribe=void 0,this.unsubscribeOs?.(),this.unsubscribeOs=void 0,clearInterval(this.ticker),this.ticker=void 0,clearTimeout(this.closer),this.releaseTrap()}onTasks(e){this.tasks=e,this.now=Date.now();for(let t of e.entries)this.announceChange(t);let t=u(e).running>0;t&&!this.ticker?this.ticker=setInterval(()=>{this.now=Date.now()},1e3):!t&&this.ticker&&(clearInterval(this.ticker),this.ticker=void 0),this.scheduleAutoClose()}announceChange(e){let t=e.progress.taskId,n=e.progress.state??`running`;if(this.announced.get(t)===n)return;this.announced.set(t,n);let r=e.progress.title||g(`tasks`);A(f(n===`running`?`taskStarted`:n===`done`?`taskFinishedAnnounce`:n===`failed`?`taskFailedAnnounce`:`taskCancelledAnnounce`,{title:r}),{politeness:`polite`})}scheduleAutoClose(){clearTimeout(this.closer);let e=this.tasks.entries.filter(e=>e.progress.blocking&&s(e.progress)&&e.finishedAt!==void 0&&(e.progress.closeAfterSeconds??0)>0).map(e=>e.finishedAt+e.progress.closeAfterSeconds*1e3-Date.now()).filter(e=>e>0);e.length>0&&(this.closer=setTimeout(()=>{this.now=Date.now(),this.scheduleAutoClose()},Math.min(...e)+20))}updated(e){let t=l(this.tasks,this.now),n=this.renderRoot.querySelector(`.modal`);t&&n?this.trappedTask===t.progress.taskId?this.trap?.refresh():(this.releaseTrap(),this.trappedTask=t.progress.taskId,this.trap=T(n)):this.releaseTrap()}releaseTrap(){this.trap?.release(),this.trap=void 0,this.trappedTask=void 0}stateLabel(e){switch(e.progress.state){case`done`:return g(`taskDone`);case`failed`:return g(`taskFailed`);case`cancelled`:return g(`taskCancelled`);default:return g(`taskRunning`)}}renderBar(e){let t=e.progress,n=p(t),r=s(t)&&n===void 0?100:n,a=j(t),o=[t.text,a?f(`taskStepCount`,a):null].filter(Boolean).join(` · `);return x`
            <div class="bar ${r===void 0?`bar--indeterminate`:``} bar--${t.state??`running`}"
                 role="progressbar" aria-label="${t.title||g(`progress`)}"
                 aria-valuemin="0" aria-valuemax="100"
                 aria-valuenow="${r===void 0?i:r}"
                 aria-valuetext="${o||i}">
                <div class="bar-fill" style="${r===void 0?``:`width: ${r}%`}"></div>
            </div>`}renderMeta(e){let t=j(e.progress),n=s(e.progress)?null:I(e.progress.etaSeconds);return x`
            <div class="meta">
                ${t?x`<span>${f(`taskStepCount`,t)}</span>`:i}
                <span>${f(`taskElapsed`,{time:a(d(e,this.now))})}</span>
                ${n?x`<span class="eta">${n}</span>`:i}
                <span class="state state--${e.progress.state??`running`}">${this.stateLabel(e)}</span>
            </div>`}renderButtons(e,n){let r=e.progress,a=r.taskId;return s(r)?x`
            <div class="buttons">
                ${(r.resultActions??[]).map((e,n)=>x`
                    <button class="btn ${n===0||e.style===`primary`?`btn--primary`:``}"
                            @click="${()=>{F(a,e)&&t.dismiss(a)}}">${h(e)}</button>`)}
                ${r.state===`failed`&&r.retryable&&e.origin?.retry?x`
                    <button class="btn btn--primary" @click="${()=>P(a)}">${g(`retry`)}</button>`:i}
                <button class="btn" @click="${()=>t.dismiss(a)}">${g(n?`close`:`dismiss`)}</button>
            </div>`:x`
                <div class="buttons">
                    ${n&&r.backgroundable?x`
                        <button class="btn" @click="${()=>t.moveToBackground(a)}">${g(`taskBackground`)}</button>`:i}
                    ${r.cancellable?x`
                        <button class="btn" @click="${()=>void N(a)}">${g(`cancel`)}</button>`:i}
                </div>`}renderTask(e,t){let n=e.progress;return x`
            <div class="task task--${n.state??`running`}">
                <div class="task-title" id="${t?`mateu-task-title`:i}">${n.title}</div>
                ${n.text?x`<div class="task-text">${n.text}</div>`:i}
                ${n.state===`failed`&&n.error?x`<div class="task-error" role="alert">${n.error}</div>`:i}
                ${this.renderBar(e)}
                ${this.renderMeta(e)}
                ${this.renderButtons(e,t)}
            </div>`}renderModal(e){return x`
            <div class="backdrop"></div>
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mateu-task-title" tabindex="-1">
                ${this.renderTask(e,!0)}
            </div>`}renderList(e){return x`
            <div class="list" role="region" aria-label="${g(`tasks`)}">
                <div class="list-head">
                    <span class="list-title">${g(`tasks`)}</span>
                    ${u(this.tasks).finished>0?x`
                        <button class="link" @click="${()=>t.clearFinished()}">${g(`tasksClearFinished`)}</button>`:i}
                    <button class="icon" aria-label="${g(`close`)}" @click="${()=>{this.listOpen=!1}}">✕</button>
                </div>
                ${e.length===0?x`<div class="empty">${g(`tasksNone`)}</div>`:i}
                ${e.map(e=>this.renderTask(e,!1))}
                ${_()?x`
                    <button class="link os-notify" @click="${()=>void S()}">${g(`osNotificationsEnable`)}</button>`:i}
            </div>`}render(){let e=l(this.tasks,this.now),t=c(this.tasks).filter(t=>t!==e),n=u(this.tasks),r=t.length>0;return x`
            ${e?this.renderModal(e):i}
            ${r?x`
                <div class="dock">
                    ${this.listOpen?this.renderList(t):i}
                    <button class="indicator ${n.failed>0?`indicator--failed`:``}"
                            aria-expanded="${this.listOpen?`true`:`false`}"
                            aria-label="${n.running>0?f(`tasksShow`,{count:n.running}):g(`tasksShowIdle`)}"
                            @click="${()=>{this.listOpen=!this.listOpen}}">
                        <span class="spinner ${n.running>0?`spinner--on`:``}" aria-hidden="true"></span>
                        <span>${n.running>0?f(`tasksRunning`,{count:n.running}):g(`tasks`)}</span>
                    </button>
                </div>`:i}`}static{this.styles=k`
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
        ${C}
    `}};r([w()],L.prototype,`tasks`,void 0),r([w()],L.prototype,`listOpen`,void 0),r([w()],L.prototype,`now`,void 0),L=r([D(`mateu-task-center`)],L);export{L as MateuTaskCenter};