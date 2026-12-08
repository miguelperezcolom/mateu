import{A as e,C as t,Cr as n,D as r,E as i,Fr as a,Hn as o,M as s,N as c,Nn as l,O as u,Qn as d,Rr as f,Sr as p,T as m,Yn as h,Zn as g,b as _,d as v,f as y,j as b,jr as x,k as S,kn as C,pn as w,qn as T,rr as E,tr as D,u as O,vr as k,w as A,x as j}from"./index-BcB9U6cS.js";var M=`_progress-cancel`,N=async e=>{let t=b.find(e);if(!t)return;let n=t.origin??{};try{let t=await E.runAction(n.baseUrl??``,n.route||`_no_route`,``,M,`mateu-task-center`,void 0,n.serverSideType??``,{},{taskId:e},n.initiator??document.body,!0);for(let e of t?.commands??[])_(e,n)}catch{k({text:p(`taskCancelFailed`),variant:`error`},document.body)}},P=e=>{let t=b.find(e);t?.origin?.retry&&(b.dismiss(e),t.origin.retry())},F=(e,t)=>{let n=b.find(e)?.origin?.initiator;if(n?.isConnected)return c(t,n);if(t.route){let e=j();return!e||!o.confirmLeave()?!1:(w(e,t.route),!0)}return console.debug?.(`mateu: the screen that started the task is gone; its action cannot run there`,t.actionId),!1},I=(e,t)=>{if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return null;if(e<60)return p(`taskEtaUnderMinute`,t);if(e<3600){let r=Math.max(1,Math.round(e/60));if(r<60)return n(`taskEtaMinutes`,{n:r},t)}return n(`taskEtaHours`,{n:Math.max(1,Math.round(e/3600))},t)},L=class extends g{constructor(...e){super(...e),this.tasks=b.state,this.listOpen=!1,this.now=Date.now(),this.announced=new Map}connectedCallback(){super.connectedCallback(),this.unsubscribe=b.subscribe(e=>this.onTasks(e)),this.onTasks(b.state),this.unsubscribeOs=v(()=>this.requestUpdate())}disconnectedCallback(){super.disconnectedCallback(),this.unsubscribe?.(),this.unsubscribe=void 0,this.unsubscribeOs?.(),this.unsubscribeOs=void 0,clearInterval(this.ticker),this.ticker=void 0,clearTimeout(this.closer),this.releaseTrap()}onTasks(e){this.tasks=e,this.now=Date.now();for(let t of e.entries)this.announceChange(t);let t=A(e).running>0;t&&!this.ticker?this.ticker=setInterval(()=>{this.now=Date.now()},1e3):!t&&this.ticker&&(clearInterval(this.ticker),this.ticker=void 0),this.scheduleAutoClose()}announceChange(e){let t=e.progress.taskId,r=e.progress.state??`running`;if(this.announced.get(t)===r)return;this.announced.set(t,r);let i=e.progress.title||p(`tasks`);T(n(r===`running`?`taskStarted`:r===`done`?`taskFinishedAnnounce`:r===`failed`?`taskFailedAnnounce`:`taskCancelledAnnounce`,{title:i}),{politeness:`polite`})}scheduleAutoClose(){clearTimeout(this.closer);let e=this.tasks.entries.filter(e=>e.progress.blocking&&r(e.progress)&&e.finishedAt!==void 0&&(e.progress.closeAfterSeconds??0)>0).map(e=>e.finishedAt+e.progress.closeAfterSeconds*1e3-Date.now()).filter(e=>e>0);e.length>0&&(this.closer=setTimeout(()=>{this.now=Date.now(),this.scheduleAutoClose()},Math.min(...e)+20))}updated(e){let n=t(this.tasks,this.now),r=this.renderRoot.querySelector(`.modal`);n&&r?this.trappedTask===n.progress.taskId?this.trap?.refresh():(this.releaseTrap(),this.trappedTask=n.progress.taskId,this.trap=l(r)):this.releaseTrap()}releaseTrap(){this.trap?.release(),this.trap=void 0,this.trappedTask=void 0}stateLabel(e){switch(e.progress.state){case`done`:return p(`taskDone`);case`failed`:return p(`taskFailed`);case`cancelled`:return p(`taskCancelled`);default:return p(`taskRunning`)}}renderBar(t){let i=t.progress,a=S(i),o=r(i)&&a===void 0?100:a,s=e(i),c=[i.text,s?n(`taskStepCount`,s):null].filter(Boolean).join(` · `);return D`
            <div class="bar ${o===void 0?`bar--indeterminate`:``} bar--${i.state??`running`}"
                 role="progressbar" aria-label="${i.title||p(`progress`)}"
                 aria-valuemin="0" aria-valuemax="100"
                 aria-valuenow="${o===void 0?d:o}"
                 aria-valuetext="${c||d}">
                <div class="bar-fill" style="${o===void 0?``:`width: ${o}%`}"></div>
            </div>`}renderMeta(t){let a=e(t.progress),o=r(t.progress)?null:I(t.progress.etaSeconds);return D`
            <div class="meta">
                ${a?D`<span>${n(`taskStepCount`,a)}</span>`:d}
                <span>${n(`taskElapsed`,{time:i(m(t,this.now))})}</span>
                ${o?D`<span class="eta">${o}</span>`:d}
                <span class="state state--${t.progress.state??`running`}">${this.stateLabel(t)}</span>
            </div>`}renderButtons(e,t){let n=e.progress,i=n.taskId;return r(n)?D`
            <div class="buttons">
                ${(n.resultActions??[]).map((e,t)=>D`
                    <button class="btn ${t===0||e.style===`primary`?`btn--primary`:``}"
                            @click="${()=>{F(i,e)&&b.dismiss(i)}}">${s(e)}</button>`)}
                ${n.state===`failed`&&n.retryable&&e.origin?.retry?D`
                    <button class="btn btn--primary" @click="${()=>P(i)}">${p(`retry`)}</button>`:d}
                <button class="btn" @click="${()=>b.dismiss(i)}">${p(t?`close`:`dismiss`)}</button>
            </div>`:D`
                <div class="buttons">
                    ${t&&n.backgroundable?D`
                        <button class="btn" @click="${()=>b.moveToBackground(i)}">${p(`taskBackground`)}</button>`:d}
                    ${n.cancellable?D`
                        <button class="btn" @click="${()=>void N(i)}">${p(`cancel`)}</button>`:d}
                </div>`}renderTask(e,t){let n=e.progress;return D`
            <div class="task task--${n.state??`running`}">
                <div class="task-title" id="${t?`mateu-task-title`:d}">${n.title}</div>
                ${n.text?D`<div class="task-text">${n.text}</div>`:d}
                ${n.state===`failed`&&n.error?D`<div class="task-error" role="alert">${n.error}</div>`:d}
                ${this.renderBar(e)}
                ${this.renderMeta(e)}
                ${this.renderButtons(e,t)}
            </div>`}renderModal(e){return D`
            <div class="backdrop"></div>
            <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mateu-task-title" tabindex="-1">
                ${this.renderTask(e,!0)}
            </div>`}renderList(e){return D`
            <div class="list" role="region" aria-label="${p(`tasks`)}">
                <div class="list-head">
                    <span class="list-title">${p(`tasks`)}</span>
                    ${A(this.tasks).finished>0?D`
                        <button class="link" @click="${()=>b.clearFinished()}">${p(`tasksClearFinished`)}</button>`:d}
                    <button class="icon" aria-label="${p(`close`)}" @click="${()=>{this.listOpen=!1}}">✕</button>
                </div>
                ${e.length===0?D`<div class="empty">${p(`tasksNone`)}</div>`:d}
                ${e.map(e=>this.renderTask(e,!1))}
                ${O()?D`
                    <button class="link os-notify" @click="${()=>void y()}">${p(`osNotificationsEnable`)}</button>`:d}
            </div>`}render(){let e=t(this.tasks,this.now),r=u(this.tasks).filter(t=>t!==e),i=A(this.tasks),a=r.length>0;return D`
            ${e?this.renderModal(e):d}
            ${a?D`
                <div class="dock">
                    ${this.listOpen?this.renderList(r):d}
                    <button class="indicator ${i.failed>0?`indicator--failed`:``}"
                            aria-expanded="${this.listOpen?`true`:`false`}"
                            aria-label="${i.running>0?n(`tasksShow`,{count:i.running}):p(`tasksShowIdle`)}"
                            @click="${()=>{this.listOpen=!this.listOpen}}">
                        <span class="spinner ${i.running>0?`spinner--on`:``}" aria-hidden="true"></span>
                        <span>${i.running>0?n(`tasksRunning`,{count:i.running}):p(`tasks`)}</span>
                    </button>
                </div>`:d}`}static{this.styles=a`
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
    `}};h([x()],L.prototype,`tasks`,void 0),h([x()],L.prototype,`listOpen`,void 0),h([x()],L.prototype,`now`,void 0),L=h([f(`mateu-task-center`)],L);export{L as MateuTaskCenter};