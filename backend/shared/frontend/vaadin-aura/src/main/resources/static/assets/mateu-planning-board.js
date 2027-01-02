
import{N as e,O as t,T as n,c as r,o as i,s as a,w as o}from"./vendor-lit.js";import{ct as s,ht as c,pt as l,vt as u}from"./mateu-vaadin-aura.js";import{i as d,r as f}from"./chromeTexts.js";import{t as p}from"./uiLocale.js";var m=(e,t,n,r)=>{if(t.length){let n=Math.max(e.startIdx,Math.min(r-1,e.endIdx+t.length));return{...e,mode:`resize`,resourceId:e.originResourceId,endIdx:n}}let i=e.endIdx-e.startIdx,a=Math.max(0,Math.min(r-1-i,e.startIdx+(t.days??0))),o=n.indexOf(e.resourceId),s=Math.max(0,Math.min(n.length-1,o+(t.rows??0)));return{...e,mode:`move`,startIdx:a,endIdx:a+i,resourceId:n[s]??e.resourceId}},h=e=>!!e&&(e.resourceId!==e.originResourceId||e.startIdx!==e.originStartIdx||e.endIdx!==e.originEndIdx),g=e=>String(e).padStart(2,`0`),_=e=>new Date(e.slice(0,10)+`T00:00:00`),v=e=>`${e.getFullYear()}-${g(e.getMonth()+1)}-${g(e.getDate())}`,y=(e,t)=>new Date(e.getFullYear(),e.getMonth(),e.getDate()+t),b=(e,t)=>Math.round((t.getTime()-e.getTime())/864e5),x=(e,t)=>{let n=/(\d{1,2}):(\d{2})/.exec(e??``);return n?Number(n[1])*60+Number(n[2]):t},S=(e,t)=>{let n=t.flatMap(e=>[e.start,e.end]).filter(e=>!!e).map(e=>e.slice(0,10)).sort((e,t)=>e.localeCompare(t)),r=e.from&&e.to,i=r?e.from:e.slotMinutes?e.from??e.to??n[0]:n[0],a=r?e.to:e.slotMinutes&&(e.from||e.to)?i:n[n.length-1];if(!i||!a)return;let o=_(i),s=b(o,_(a))+1;if(!(s>0))return;let c=Array.from({length:s},(e,t)=>y(o,t)),l=e=>v(y(o,e)),u=e.slotMinutes??0;if(!(u>0))return{count:s,byHours:!1,perDay:1,days:c,hours:[],startOf:e=>b(o,_(e)),endOf:e=>b(o,_(e)),startAt:l,endAt:l,text:(e,t)=>_(e).toLocaleDateString(t),now:e=>{let t=b(o,new Date(e.getFullYear(),e.getMonth(),e.getDate()));return t>=0&&t<s?t+.5:void 0}};let d=x(e.dayStart,0),f=Math.max(d+u,x(e.dayEnd,1440)||1440),p=Math.ceil((f-d)/u),m=p*s,h=(e,t)=>e*p+(s>1?Math.min(p,Math.max(0,(t-d)/u)):(t-d)/u),S=(e,t)=>h(b(o,_(e)),x(e.slice(10),t)),C=(e,t)=>{let n=Math.round(d+(e-t*p)*u);return`${l(t+Math.floor(n/1440))}T${g(Math.floor((n%1440+1440)%1440/60))}:${g((n%60+60)%60)}`},w=e=>s>1?Math.min(s-1,Math.max(0,Math.floor(e/p))):0,T=[];for(let e=0;e<p;e++){let t=d+e*u,n=T[T.length-1];n&&Math.floor(n.minutes/60)===Math.floor(t/60)?n.span++:T.push({minutes:t,span:1})}return{count:m,byHours:!0,perDay:p,days:c,hours:T,startOf:e=>S(e,0),endOf:e=>S(e,1440)-1,startAt:e=>C(e,w(e)),endAt:e=>C(e+1,w(Math.ceil(e))),text:(e,t)=>new Date(e).toLocaleString(t,{...s>1?{day:`numeric`,month:`short`}:{},hour:`2-digit`,minute:`2-digit`}),now:e=>{let t=b(o,new Date(e.getFullYear(),e.getMonth(),e.getDate())),n=(e.getHours()*60+e.getMinutes()-d)/u;return t>=0&&t<s&&n>=0&&n<=p?t*p+n:void 0}}},C=e=>{let t=Array(e.length).fill(0),n=[];for(let r of e.map((e,t)=>t).sort((t,n)=>e[t].start-e[n].start||t-n)){let i=n.findIndex(t=>t<=e[r].start+1e-6);t[r]=i<0?n.length:i,n[t[r]]=e[r].end+1}return{line:t,lines:Math.max(1,n.length)}},w=(e,t)=>({startIdx:Math.min(e,t),endIdx:Math.max(e,t)}),T=(e,t,n,r)=>e===`start`?{startIdx:Math.min(r,n),endIdx:n}:{startIdx:t,endIdx:Math.max(r,t)},E=class extends o{constructor(...e){super(...e),this.resources=[],this.blocks=[],this.attributeColumns=[],this.resize=null,this.range=null,this.drag=null,this.pending=null,this.activeBlockId=null,this.dragStartX=0,this.dragStartY=0,this.laneRects=[],this.onDragKeydown=e=>{e.key===`Escape`&&(this.drag||this.resize||this.range)&&(e.stopPropagation(),this.endDrag())}}static{this.styles=[c,e`
        :host {
            display: block;
            width: 100%;
            font-size: var(--lumo-font-size-s, .875rem);
        }
        .block:focus-visible {
            outline: 2px solid var(--lumo-primary-color, #1a73e8);
            outline-offset: 2px;
        }
        .tools {
            display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; margin-bottom: .35rem;
        }
        .tools button {
            font: inherit; min-width: 2rem; min-height: 2rem; cursor: pointer;
            border: 1px solid var(--lumo-contrast-20pct, rgba(0,0,0,.15)); border-radius: var(--lumo-border-radius-m, 6px);
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
        }
        .tools button.apply { background: var(--lumo-primary-color, #1a73e8); color: var(--lumo-primary-contrast-color, #fff); }
        .tools .pending { color: var(--lumo-secondary-text-color, #666); margin: 0 .35rem; }
        .sr-only {
            position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
            overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; border: 0;
        }
        .frame {
            display: grid;
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08));
            border-radius: var(--lumo-border-radius-l, 12px);
            overflow-x: auto;
        }
        /* the frame scrolls sideways at phone width: it takes the focus so a keyboard user can
           scroll it too (WCAG 2.1.1, W-V-SCROLLREGION) */
        .frame:focus-visible {
            outline: 2px solid var(--lumo-primary-color);
            outline-offset: 2px;
        }
        .corner, .label, .group, .day-head {
            border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            box-sizing: border-box;
        }
        .corner, .label, .group {
            position: sticky;
            left: 0;
            z-index: 3;
            background: var(--lumo-base-color, #fff);
        }
        .corner, .day-head {
            font-weight: 600;
            color: var(--lumo-secondary-text-color, #666);
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.03));
        }
        .corner {
            padding: .45rem .75rem;
            background: var(--lumo-base-color, #fff);
        }
        .day-head {
            text-align: center;
            padding: .3rem .1rem;
            border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            white-space: nowrap;
            overflow: hidden;
            font-weight: 400;
            line-height: 1.15;
        }
        .day-head.hour { text-align: start; padding-inline-start: .25rem; font-size: .9em; } /* design-token-ok: relative to the board head */
        .day-head.hour .num { font-weight: 400; }
        .day-head .dow {
            display: block;
            font-size: .7em;
            text-transform: uppercase;
            color: var(--lumo-secondary-text-color, #5f6b7a);
        }
        .day-head .num {
            font-weight: 600;
        }
        .day-head.weekend {
            background: var(--lumo-contrast-10pct, rgba(0,0,0,.06));
        }
        .day-head.today .num {
            color: var(--lumo-primary-text-color, var(--lumo-primary-color, #1a73e8));
        }
        .group {
            grid-column: 1 / -1;
            padding: .3rem .75rem;
            font-weight: 600;
            font-size: .8em;
            text-transform: uppercase;
            letter-spacing: .04em;
            color: var(--lumo-secondary-text-color, #666);
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.03));
        }
        .label {
            padding: .55rem .75rem;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            border-right: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
        }
        .lane {
            grid-column: 2 / -1;
            position: relative;
            border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            min-height: 2.2rem;
            box-sizing: border-box;
        }
        .cells {
            position: absolute;
            inset: 0;
            display: grid;
            grid-auto-flow: column;
            grid-auto-columns: 1fr;
        }
        .cell {
            border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.05));
        }
        .cell.weekend {
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.03));
        }
        .today-line {
            position: absolute;
            top: 0;
            bottom: 0;
            width: 2px;
            background: var(--lumo-error-color, #e11d48);
            opacity: .45;
            pointer-events: none;
        }
        .block {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            height: 1.5rem;
            line-height: 1.5rem;
            border-radius: .5rem;
            background: var(--mateu-planning-block, var(--lumo-primary-color, #1a73e8));
            color: var(--mateu-planning-block-ink, var(--lumo-primary-contrast-color, #fff));
            padding: 0 .5rem;
            box-sizing: border-box;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 4px;
            user-select: none;
            -webkit-user-select: none;
            touch-action: none;
        }
        .block.clickable {
            cursor: pointer;
        }
        .block.draggable {
            cursor: grab;
        }
        .block.dragging {
            opacity: .35;
            cursor: grabbing;
        }
        .label { display: flex; align-items: center; gap: .5rem; }
        .label .res-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; display: inline-flex; align-items: center; gap: .3rem; }
        .label .attr, .corner .attr {
            flex: 0 0 4rem; overflow: hidden; text-overflow: ellipsis; color: var(--lumo-secondary-text-color, #666);
            font-size: .85em;
        }
        .corner { display: flex; align-items: center; gap: .5rem; }
        .corner .res-name { flex: 1 1 auto; }
        .block vaadin-icon, .label vaadin-icon { width: .9rem; height: .9rem; vertical-align: -2px; margin-right: .2rem; }
        .handle {
            position: absolute; top: 0; bottom: 0; width: 6px; cursor: ew-resize; z-index: 1;
        }
        .handle.start { left: 0; }
        .handle.end { right: 0; }
        .handle:hover { background: rgba(255,255,255,.35); }
        .cells.selectable { cursor: crosshair; }
        .range {
            position: absolute; top: 15%; bottom: 15%;
            background: var(--lumo-primary-color-10pct, rgba(26,115,232,.12));
            border: 1px solid var(--lumo-primary-color-50pct, rgba(26,115,232,.5));
            border-radius: .35rem; pointer-events: none; z-index: 1;
        }
        .ghost {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            height: 1.5rem;
            border-radius: .5rem;
            border: 2px dashed var(--lumo-primary-color, #1a73e8);
            background: var(--lumo-primary-color-10pct, rgba(26,115,232,.12));
            box-sizing: border-box;
            pointer-events: none;
            z-index: 2;
        }
    `]}window(){return S(this,this.blocks)}between(e,t,n){return{_start:e.startAt(t),_end:e.endAt(n)}}onBlockPointerDown(e,t,n){if(!this.moveActionId&&!this.selectActionId)return;e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),this.dragStartX=e.clientX,this.dragStartY=e.clientY;let r=this.window();if(!r)return;let i=r.endOf(t.end)-n+1,a=r.byHours?i:Math.max(1,i);this.laneRects=[...this.renderRoot.querySelectorAll(`.lane[data-resource-id]`)].map(e=>({resourceId:e.dataset.resourceId,rect:e.getBoundingClientRect()}));let o=this.dayAt(t.resourceId,e.clientX)??n;this.drag={blockId:t.id,duration:a,grabOffset:o-n,originResourceId:t.resourceId,originStartIdx:n,targetResourceId:t.resourceId,targetStartIdx:n,moved:!1},window.addEventListener(`keydown`,this.onDragKeydown)}dayAt(e,t){let n=this.laneRects.find(t=>t.resourceId===e),r=this.window();if(!n||!r||n.rect.width===0)return null;let i=Math.floor((t-n.rect.left)/n.rect.width*r.count);return Math.max(0,Math.min(r.count-1,i))}onBlockPointerMove(e){if(!this.drag||!this.drag.moved&&Math.abs(e.clientX-this.dragStartX)<4&&Math.abs(e.clientY-this.dragStartY)<4||!this.moveActionId)return;let t=this.window();if(!t)return;let n=this.laneRects.find(t=>e.clientY>=t.rect.top&&e.clientY<=t.rect.bottom)??this.laneRects.find(e=>e.resourceId===this.drag.targetResourceId);if(!n)return;let r=this.dayAt(n.resourceId,e.clientX);if(r==null)return;let i=Math.max(0,Math.min(t.count-this.drag.duration,r-this.drag.grabOffset));this.drag={...this.drag,moved:!0,targetResourceId:n.resourceId,targetStartIdx:i}}onBlockPointerUp(e){let t=this.drag;if(this.endDrag(),!t)return;if(!t.moved){this.selectActionId&&this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:this.selectActionId,parameters:{_blockId:e.id}},bubbles:!0,composed:!0}));return}if(!this.moveActionId||t.targetResourceId===t.originResourceId&&t.targetStartIdx===t.originStartIdx)return;let n=this.window();n&&this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:this.moveActionId,parameters:{_blockId:t.blockId,_resourceId:t.targetResourceId,...this.between(n,t.targetStartIdx,t.targetStartIdx+t.duration-1)}},bubbles:!0,composed:!0}))}emit(e,t){this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:e,parameters:t},bubbles:!0,composed:!0}))}measureLanes(){this.laneRects=[...this.renderRoot.querySelectorAll(`.lane[data-resource-id]`)].map(e=>({resourceId:e.dataset.resourceId,rect:e.getBoundingClientRect()}))}onHandlePointerDown(e,t,n,r,i){this.resizeActionId&&(e.preventDefault(),e.stopPropagation(),e.currentTarget.setPointerCapture(e.pointerId),this.measureLanes(),this.resize={blockId:t.id,resourceId:t.resourceId,edge:n,startIdx:r,endIdx:i,originStartIdx:r,originEndIdx:i},window.addEventListener(`keydown`,this.onDragKeydown))}onHandlePointerMove(e){if(!this.resize)return;e.stopPropagation();let t=this.dayAt(this.resize.resourceId,e.clientX);t!=null&&(this.resize={...this.resize,...T(this.resize.edge,this.resize.originStartIdx,this.resize.originEndIdx,t)})}onHandlePointerUp(e){e.stopPropagation();let t=this.resize;this.endDrag();let n=this.window();t&&n&&this.resizeActionId&&(t.startIdx!==t.originStartIdx||t.endIdx!==t.originEndIdx)&&this.emit(this.resizeActionId,{_blockId:t.blockId,_resourceId:t.resourceId,...this.between(n,t.startIdx,t.endIdx)})}onCellsPointerDown(e,t){if(!this.rangeSelectActionId||e.button>0)return;e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),this.measureLanes();let n=this.dayAt(t,e.clientX);n!=null&&(this.range={resourceId:t,anchorIdx:n,currentIdx:n},window.addEventListener(`keydown`,this.onDragKeydown))}onCellsPointerMove(e){if(!this.range)return;let t=this.dayAt(this.range.resourceId,e.clientX);t!=null&&t!==this.range.currentIdx&&(this.range={...this.range,currentIdx:t})}onCellsPointerUp(){let e=this.range;this.endDrag();let t=this.window();if(!e||!t||!this.rangeSelectActionId)return;let{startIdx:n,endIdx:r}=w(e.anchorIdx,e.currentIdx);this.emit(this.rangeSelectActionId,{_resourceId:e.resourceId,...this.between(t,n,r)})}blockIdx(e,t){return{startIdx:t.startOf(e.start),endIdx:t.endOf(e.end)}}nudge(e,t){let n=this.window(),r=this.blocks.find(t=>t.id===e);if(!n||!r||!r.start||!r.end||(t.length?!this.resizeActionId:!this.moveActionId))return;let{startIdx:i,endIdx:a}=this.blockIdx(r,n),o=this.pending?.blockId===e&&this.pending.mode===(t.length?`resize`:`move`)?this.pending:{blockId:e,mode:t.length?`resize`:`move`,resourceId:r.resourceId,startIdx:i,endIdx:a,originResourceId:r.resourceId,originStartIdx:i,originEndIdx:a};this.pending=m(o,t,this.resources.map(e=>e.id),n.count)}applyPending(){let e=this.pending;this.pending=null;let t=this.window();if(!e||!t||!h(e))return!1;let n=e.mode===`resize`?this.resizeActionId:this.moveActionId;return n?(this.emit(n,{_blockId:e.blockId,_resourceId:e.resourceId,...this.between(t,e.startIdx,e.endIdx)}),!0):!1}cancelPending(){this.pending=null}onBlockKeydown(e,t){let n=t.id,r={ArrowLeft:{days:-1},ArrowRight:{days:1},ArrowUp:{rows:-1},ArrowDown:{rows:1}};if(e.key in r)e.preventDefault(),e.shiftKey&&(e.key===`ArrowLeft`||e.key===`ArrowRight`)?this.nudge(n,{length:e.key===`ArrowLeft`?-1:1}):this.nudge(n,r[e.key]);else if(e.key===`Escape`&&this.pending)e.preventDefault(),e.stopPropagation(),this.cancelPending();else if(e.key===`Enter`||e.key===` `){if(e.preventDefault(),this.applyPending())return;this.selectActionId?this.emit(this.selectActionId,{_blockId:n}):this.openActionId&&this.emit(this.openActionId,{_blockId:n})}}pendingText(){let e=this.pending,t=this.window();if(!e||!t)return``;let n=this.blocks.find(t=>t.id===e.blockId),r=this.resources.find(t=>t.id===e.resourceId);return d(`planningPending`,{block:n?.label??e.blockId,resource:r?.label??e.resourceId,start:t.text(t.startAt(e.startIdx),p()),end:t.text(t.endAt(e.endIdx),p())})}renderTools(){let e=this.pending?.blockId??this.activeBlockId;if(!e||!this.moveActionId&&!this.resizeActionId)return n;let r=(e,n,r)=>t`
            <button type="button" aria-label="${e}" title="${e}" @click="${r}">${n}</button>`;return t`
            <div class="tools" role="toolbar" aria-label="${this.blocks.find(t=>t.id===e)?.label??``}"
                 @focusin="${()=>{this.activeBlockId=e}}">
                ${this.moveActionId?t`
                    ${r(this.slotMinutes?f(`planningBefore`):f(`planningEarlier`),`◀`,()=>this.nudge(e,{days:-1}))}
                    ${r(this.slotMinutes?f(`planningAfter`):f(`planningLater`),`▶`,()=>this.nudge(e,{days:1}))}
                    ${r(f(`planningRowUp`),`▲`,()=>this.nudge(e,{rows:-1}))}
                    ${r(f(`planningRowDown`),`▼`,()=>this.nudge(e,{rows:1}))}`:n}
                ${this.resizeActionId?t`
                    ${r(this.slotMinutes?f(`planningLess`):f(`planningShorter`),`−`,()=>this.nudge(e,{length:-1}))}
                    ${r(this.slotMinutes?f(`planningMore`):f(`planningLonger`),`+`,()=>this.nudge(e,{length:1}))}`:n}
                <span class="pending" aria-live="polite">${this.pendingText()}</span>
                ${h(this.pending)?t`
                    <button type="button" class="apply" @click="${()=>this.applyPending()}">${f(`apply`)}</button>
                    <button type="button" @click="${()=>this.cancelPending()}">${f(`cancel`)}</button>`:n}
            </div>`}endDrag(){this.drag=null,this.resize=null,this.range=null,window.removeEventListener(`keydown`,this.onDragKeydown)}connectedCallback(){super.connectedCallback(),this.clock=setInterval(()=>{this.slotMinutes&&this.requestUpdate()},6e4)}disconnectedCallback(){super.disconnectedCallback(),clearInterval(this.clock),window.removeEventListener(`keydown`,this.onDragKeydown)}render(){let e=this.window();if(!e||!this.resources.length)return t``;let n=e.now(new Date),r=n==null?-1:Math.floor(n/e.perDay),i=[],a;return this.resources.forEach(r=>{r.group&&r.group!==a&&i.push(t`<div class="group">${r.group}</div>`),a=r.group,i.push(this.renderRow(r,e,n))}),t`
            ${this.renderTools()}
            <span id="planning-keys" class="sr-only">${f(`planningKeys`)}</span>
            <div class="frame" tabindex="0" role="region" aria-label="${f(`planningBoard`)}" style="grid-template-columns: minmax(${8+4.5*this.attributeColumns.length}rem, ${12+4.5*this.attributeColumns.length}rem) repeat(${e.count}, minmax(${e.byHours?Math.max(1,3.2*this.slotMinutes/60):2.2}rem, 1fr));">
                <div class="corner"><span class="res-name">${f(`resource`)}</span>${this.attributeColumns.map(e=>t`<span class="attr">${e}</span>`)}</div>
                ${e.byHours?this.renderHourHeads(e,r):e.days.map((e,n)=>t`
                    <div class="day-head ${this.isWeekend(e)?`weekend`:``} ${n===r?`today`:``}">
                        <span class="dow">${e.toLocaleDateString(p(),{weekday:`short`})}</span>
                        <span class="num">${e.getDate()}</span>
                    </div>
                `)}
                ${i}
            </div>
        `}renderHourHeads(e,r){let i=new Intl.DateTimeFormat(p(),{hour:`numeric`}).resolvedOptions().hour12,a=e=>new Date(2e3,0,1,0,e).toLocaleTimeString(p(),i&&e%60==0?{hour:`numeric`}:{hour:`2-digit`,minute:`2-digit`});return t`
            ${e.days.length>1?t`${e.days.map((n,i)=>t`
                <div class="day-head day ${i===r?`today`:``}" style="grid-column: span ${e.perDay};">
                    <span class="num">${n.toLocaleDateString(p(),{weekday:`short`,day:`numeric`,month:`short`})}</span></div>`)}
                <div class="corner"></div>`:n}
            ${e.days.map(()=>e.hours.map(e=>t`
                <div class="day-head hour" style="grid-column: span ${e.span};"><span class="num">${a(e.minutes)}</span></div>`))}`}isWeekend(e){return e.getDay()===0||e.getDay()===6}renderRow(e,r,i){let a=100/r.count,o=this.blocks.filter(t=>t.resourceId===e.id&&t.start&&t.end),c=o.map(e=>{let{startIdx:t,endIdx:n}=this.blockIdx(e,r);return{start:t,end:n}}),{line:u,lines:d}=r.byHours?C(c):{line:[],lines:1},f=this.drag?.moved&&this.drag.targetResourceId===e.id?this.drag:null,m=this.pending&&h(this.pending)&&this.pending.resourceId===e.id?this.pending:null;return t`
            <div class="label" title="${e.label??``}">
                <span class="res-name">${e.icon?l(e.icon):n}${e.label}</span>
                ${this.attributeColumns.map((n,r)=>t`<span class="attr">${(e.attributes??[])[r]??``}</span>`)}
            </div>
            <div class="lane" data-resource-id="${e.id}" style="${d>1?`min-height: ${d*1.75+.5}rem;`:n}">
                <div class="cells ${this.rangeSelectActionId?`selectable`:``}"
                     @pointerdown="${t=>this.onCellsPointerDown(t,e.id)}"
                     @pointermove="${e=>this.onCellsPointerMove(e)}"
                     @pointerup="${()=>this.onCellsPointerUp()}"
                     @pointercancel="${()=>this.endDrag()}">
                    ${r.byHours?r.days.map(()=>r.hours.map(e=>t`<div class="cell" style="grid-column: span ${e.span};"></div>`)):r.days.map(e=>t`<div class="cell ${this.isWeekend(e)?`weekend`:``}"></div>`)}
                </div>
                ${i==null?n:t`<div class="today-line" style="left: ${i*a}%;"></div>`}
                ${o.map((e,i)=>{let{start:o,end:f}=c[i];if(f<=-1||o>=r.count)return n;let m=Math.max(0,o),h=Math.min(r.count-1,f),g=this.drag?.moved&&this.drag.blockId===e.id,_=this.resize?.blockId===e.id?this.resize:null,v=_?Math.max(0,_.startIdx):m,y=_?Math.min(r.count-1,_.endIdx):h,b=e.summary??`${e.label??``} · ${r.byHours?`${r.text(e.start,p())} → ${r.text(e.end,p())}`:`${e.start} → ${e.end}`}${e.status?` · ${e.status}`:``}`;return t`
                        <div class="block ${this.selectActionId?`clickable`:``} ${this.moveActionId?`draggable`:``} ${g?`dragging`:``}"
                             title="${b}"
                             tabindex="0" role="button"
                             aria-label="${b}"
                             aria-describedby="${this.moveActionId||this.resizeActionId?`planning-keys`:n}"
                             @keydown="${t=>this.onBlockKeydown(t,e)}"
                             @focus="${()=>{this.activeBlockId=e.id}}"
                             style="${d>1?`top: ${u[i]*1.75+1.125}rem; `:``}left: ${v*a}%; width: ${(y-v+1)*a}%; ${e.color?`--mateu-planning-block: ${e.color}; ${s(e.color)?`--mateu-planning-block-ink: ${s(e.color)};`:``}`:``}"
                             @dblclick="${this.openActionId?()=>this.emit(this.openActionId,{_blockId:e.id}):n}"
                             @pointerdown="${t=>this.onBlockPointerDown(t,e,o)}"
                             @pointermove="${e=>this.onBlockPointerMove(e)}"
                             @pointerup="${()=>this.onBlockPointerUp(e)}"
                             @pointercancel="${()=>this.endDrag()}"
                        >${this.resizeActionId?t`<span class="handle start"
                                @pointerdown="${t=>this.onHandlePointerDown(t,e,`start`,o,f)}"
                                @pointermove="${e=>this.onHandlePointerMove(e)}"
                                @pointerup="${e=>this.onHandlePointerUp(e)}"></span>`:n}${e.icon?l(e.icon):n}${e.label}${this.resizeActionId?t`<span class="handle end"
                                @pointerdown="${t=>this.onHandlePointerDown(t,e,`end`,o,f)}"
                                @pointermove="${e=>this.onHandlePointerMove(e)}"
                                @pointerup="${e=>this.onHandlePointerUp(e)}"></span>`:n}</div>
                    `})}
                ${this.range&&this.range.resourceId===e.id?(()=>{let{startIdx:e,endIdx:n}=w(this.range.anchorIdx,this.range.currentIdx);return t`<div class="range" style="left: ${e*a}%; width: ${(n-e+1)*a}%;"></div>`})():n}
                ${m?t`
                    <div class="ghost pending-ghost"
                         style="left: ${m.startIdx*a}%; width: ${(m.endIdx-m.startIdx+1)*a}%;"></div>
                `:n}
                ${f?t`
                    <div class="ghost"
                         style="left: ${f.targetStartIdx*a}%; width: ${Math.min(f.duration,r.count-f.targetStartIdx)*a}%;"></div>
                `:n}
            </div>
        `}};u([a({type:Array})],E.prototype,`resources`,void 0),u([a({type:Array})],E.prototype,`blocks`,void 0),u([a()],E.prototype,`from`,void 0),u([a()],E.prototype,`to`,void 0),u([a({type:Number})],E.prototype,`slotMinutes`,void 0),u([a()],E.prototype,`dayStart`,void 0),u([a()],E.prototype,`dayEnd`,void 0),u([a()],E.prototype,`moveActionId`,void 0),u([a()],E.prototype,`selectActionId`,void 0),u([a({type:Array})],E.prototype,`attributeColumns`,void 0),u([a()],E.prototype,`resizeActionId`,void 0),u([a()],E.prototype,`openActionId`,void 0),u([a()],E.prototype,`rangeSelectActionId`,void 0),u([i()],E.prototype,`resize`,void 0),u([i()],E.prototype,`range`,void 0),u([i()],E.prototype,`drag`,void 0),u([i()],E.prototype,`pending`,void 0),u([i()],E.prototype,`activeBlockId`,void 0),E=u([r(`mateu-planning-board`)],E);export{E as MateuPlanningBoard,m as nudged,h as pendingChanged,w as rangeOf,T as resizedDays};