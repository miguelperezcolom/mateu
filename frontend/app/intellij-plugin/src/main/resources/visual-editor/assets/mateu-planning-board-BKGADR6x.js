import{Ar as e,Ct as t,Fi as n,Pi as r,St as i,Ui as a,Wi as o,Xi as s,ai as c,li as l,oi as u,qi as d,ti as f,xr as p}from"./index-Dk_7GdcG.js";var m=(e,t,n,r)=>{if(t.length){let n=Math.max(e.startIdx,Math.min(r-1,e.endIdx+t.length));return{...e,mode:`resize`,resourceId:e.originResourceId,endIdx:n}}let i=e.endIdx-e.startIdx,a=Math.max(0,Math.min(r-1-i,e.startIdx+(t.days??0))),o=n.indexOf(e.resourceId),s=Math.max(0,Math.min(n.length-1,o+(t.rows??0)));return{...e,mode:`move`,startIdx:a,endIdx:a+i,resourceId:n[s]??e.resourceId}},h=e=>!!e&&(e.resourceId!==e.originResourceId||e.startIdx!==e.originStartIdx||e.endIdx!==e.originEndIdx),g,_=(e,t)=>({startIdx:Math.min(e,t),endIdx:Math.max(e,t)}),v=(e,t,n,r)=>e===`start`?{startIdx:Math.min(r,n),endIdx:n}:{startIdx:t,endIdx:Math.max(r,t)},y=class extends c{static{g=this}constructor(...e){super(...e),this.resources=[],this.blocks=[],this.attributeColumns=[],this.resize=null,this.range=null,this.drag=null,this.pending=null,this.activeBlockId=null,this.dragStartX=0,this.dragStartY=0,this.laneRects=[],this.onDragKeydown=e=>{e.key===`Escape`&&(this.drag||this.resize||this.range)&&(e.stopPropagation(),this.endDrag())}}static{this.styles=[e,d`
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
    `]}static parse(e){return new Date(e+`T00:00:00`)}static iso(e){let t=e=>String(e).padStart(2,`0`);return`${e.getFullYear()}-${t(e.getMonth()+1)}-${t(e.getDate())}`}static addDays(e,t){return new Date(e.getFullYear(),e.getMonth(),e.getDate()+t)}static daysBetween(e,t){return Math.round((t.getTime()-e.getTime())/864e5)}window(){if(this.from&&this.to){let e=g.parse(this.from),t=g.daysBetween(e,g.parse(this.to))+1;return t>0?{from:e,days:t}:null}let e=this.blocks.flatMap(e=>[e.start,e.end]).filter(e=>!!e).map(e=>g.parse(e));if(!e.length)return null;let t=new Date(Math.min(...e.map(e=>e.getTime()))),n=new Date(Math.max(...e.map(e=>e.getTime())));return{from:t,days:g.daysBetween(t,n)+1}}onBlockPointerDown(e,t,n){if(!this.moveActionId&&!this.selectActionId||(e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),this.dragStartX=e.clientX,this.dragStartY=e.clientY,!this.window()))return;let r=g.parse(t.start),i=g.parse(t.end),a=Math.max(1,g.daysBetween(r,i)+1);this.laneRects=[...this.renderRoot.querySelectorAll(`.lane[data-resource-id]`)].map(e=>({resourceId:e.dataset.resourceId,rect:e.getBoundingClientRect()}));let o=this.dayAt(t.resourceId,e.clientX)??n;this.drag={blockId:t.id,duration:a,grabOffsetDays:o-n,originResourceId:t.resourceId,originStartIdx:n,targetResourceId:t.resourceId,targetStartIdx:n,moved:!1},window.addEventListener(`keydown`,this.onDragKeydown)}dayAt(e,t){let n=this.laneRects.find(t=>t.resourceId===e),r=this.window();if(!n||!r||n.rect.width===0)return null;let i=Math.floor((t-n.rect.left)/n.rect.width*r.days);return Math.max(0,Math.min(r.days-1,i))}onBlockPointerMove(e){if(!this.drag||!this.drag.moved&&Math.abs(e.clientX-this.dragStartX)<4&&Math.abs(e.clientY-this.dragStartY)<4||!this.moveActionId)return;let t=this.window();if(!t)return;let n=this.laneRects.find(t=>e.clientY>=t.rect.top&&e.clientY<=t.rect.bottom)??this.laneRects.find(e=>e.resourceId===this.drag.targetResourceId);if(!n)return;let r=this.dayAt(n.resourceId,e.clientX);if(r==null)return;let i=Math.max(0,Math.min(t.days-this.drag.duration,r-this.drag.grabOffsetDays));this.drag={...this.drag,moved:!0,targetResourceId:n.resourceId,targetStartIdx:i}}onBlockPointerUp(e){let t=this.drag;if(this.endDrag(),!t)return;if(!t.moved){this.selectActionId&&this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:this.selectActionId,parameters:{_blockId:e.id}},bubbles:!0,composed:!0}));return}if(!this.moveActionId||t.targetResourceId===t.originResourceId&&t.targetStartIdx===t.originStartIdx)return;let n=this.window();if(!n)return;let r=g.addDays(n.from,t.targetStartIdx),i=g.addDays(r,t.duration-1);this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:this.moveActionId,parameters:{_blockId:t.blockId,_resourceId:t.targetResourceId,_start:g.iso(r),_end:g.iso(i)}},bubbles:!0,composed:!0}))}emit(e,t){this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:e,parameters:t},bubbles:!0,composed:!0}))}measureLanes(){this.laneRects=[...this.renderRoot.querySelectorAll(`.lane[data-resource-id]`)].map(e=>({resourceId:e.dataset.resourceId,rect:e.getBoundingClientRect()}))}onHandlePointerDown(e,t,n,r,i){this.resizeActionId&&(e.preventDefault(),e.stopPropagation(),e.currentTarget.setPointerCapture(e.pointerId),this.measureLanes(),this.resize={blockId:t.id,resourceId:t.resourceId,edge:n,startIdx:r,endIdx:i,originStartIdx:r,originEndIdx:i},window.addEventListener(`keydown`,this.onDragKeydown))}onHandlePointerMove(e){if(!this.resize)return;e.stopPropagation();let t=this.dayAt(this.resize.resourceId,e.clientX);t!=null&&(this.resize={...this.resize,...v(this.resize.edge,this.resize.originStartIdx,this.resize.originEndIdx,t)})}onHandlePointerUp(e){e.stopPropagation();let t=this.resize;this.endDrag();let n=this.window();t&&n&&this.resizeActionId&&(t.startIdx!==t.originStartIdx||t.endIdx!==t.originEndIdx)&&this.emit(this.resizeActionId,{_blockId:t.blockId,_resourceId:t.resourceId,_start:g.iso(g.addDays(n.from,t.startIdx)),_end:g.iso(g.addDays(n.from,t.endIdx))})}onCellsPointerDown(e,t){if(!this.rangeSelectActionId||e.button>0)return;e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),this.measureLanes();let n=this.dayAt(t,e.clientX);n!=null&&(this.range={resourceId:t,anchorIdx:n,currentIdx:n},window.addEventListener(`keydown`,this.onDragKeydown))}onCellsPointerMove(e){if(!this.range)return;let t=this.dayAt(this.range.resourceId,e.clientX);t!=null&&t!==this.range.currentIdx&&(this.range={...this.range,currentIdx:t})}onCellsPointerUp(){let e=this.range;this.endDrag();let t=this.window();if(!e||!t||!this.rangeSelectActionId)return;let{startIdx:n,endIdx:r}=_(e.anchorIdx,e.currentIdx);this.emit(this.rangeSelectActionId,{_resourceId:e.resourceId,_start:g.iso(g.addDays(t.from,n)),_end:g.iso(g.addDays(t.from,r))})}blockIdx(e,t){return{startIdx:g.daysBetween(t.from,g.parse(e.start)),endIdx:g.daysBetween(t.from,g.parse(e.end))}}nudge(e,t){let n=this.window(),r=this.blocks.find(t=>t.id===e);if(!n||!r||!r.start||!r.end||(t.length?!this.resizeActionId:!this.moveActionId))return;let{startIdx:i,endIdx:a}=this.blockIdx(r,n),o=this.pending?.blockId===e&&this.pending.mode===(t.length?`resize`:`move`)?this.pending:{blockId:e,mode:t.length?`resize`:`move`,resourceId:r.resourceId,startIdx:i,endIdx:a,originResourceId:r.resourceId,originStartIdx:i,originEndIdx:a};this.pending=m(o,t,this.resources.map(e=>e.id),n.days)}applyPending(){let e=this.pending;this.pending=null;let t=this.window();if(!e||!t||!h(e))return!1;let n=e.mode===`resize`?this.resizeActionId:this.moveActionId;return n?(this.emit(n,{_blockId:e.blockId,_resourceId:e.resourceId,_start:g.iso(g.addDays(t.from,e.startIdx)),_end:g.iso(g.addDays(t.from,e.endIdx))}),!0):!1}cancelPending(){this.pending=null}onBlockKeydown(e,t){let n=t.id,r={ArrowLeft:{days:-1},ArrowRight:{days:1},ArrowUp:{rows:-1},ArrowDown:{rows:1}};if(e.key in r)e.preventDefault(),e.shiftKey&&(e.key===`ArrowLeft`||e.key===`ArrowRight`)?this.nudge(n,{length:e.key===`ArrowLeft`?-1:1}):this.nudge(n,r[e.key]);else if(e.key===`Escape`&&this.pending)e.preventDefault(),e.stopPropagation(),this.cancelPending();else if(e.key===`Enter`||e.key===` `){if(e.preventDefault(),this.applyPending())return;this.selectActionId?this.emit(this.selectActionId,{_blockId:n}):this.openActionId&&this.emit(this.openActionId,{_blockId:n})}}pendingText(){let e=this.pending,r=this.window();if(!e||!r)return``;let i=this.blocks.find(t=>t.id===e.blockId),a=this.resources.find(t=>t.id===e.resourceId),o=e=>g.addDays(r.from,e).toLocaleDateString(t());return n(`planningPending`,{block:i?.label??e.blockId,resource:a?.label??e.resourceId,start:o(e.startIdx),end:o(e.endIdx)})}renderTools(){let e=this.pending?.blockId??this.activeBlockId;if(!e||!this.moveActionId&&!this.resizeActionId)return u;let t=(e,t,n)=>l`
            <button type="button" aria-label="${e}" title="${e}" @click="${n}">${t}</button>`;return l`
            <div class="tools" role="toolbar" aria-label="${this.blocks.find(t=>t.id===e)?.label??``}"
                 @focusin="${()=>{this.activeBlockId=e}}">
                ${this.moveActionId?l`
                    ${t(r(`planningEarlier`),`◀`,()=>this.nudge(e,{days:-1}))}
                    ${t(r(`planningLater`),`▶`,()=>this.nudge(e,{days:1}))}
                    ${t(r(`planningRowUp`),`▲`,()=>this.nudge(e,{rows:-1}))}
                    ${t(r(`planningRowDown`),`▼`,()=>this.nudge(e,{rows:1}))}`:u}
                ${this.resizeActionId?l`
                    ${t(r(`planningShorter`),`−`,()=>this.nudge(e,{length:-1}))}
                    ${t(r(`planningLonger`),`+`,()=>this.nudge(e,{length:1}))}`:u}
                <span class="pending" aria-live="polite">${this.pendingText()}</span>
                ${h(this.pending)?l`
                    <button type="button" class="apply" @click="${()=>this.applyPending()}">${r(`apply`)}</button>
                    <button type="button" @click="${()=>this.cancelPending()}">${r(`cancel`)}</button>`:u}
            </div>`}endDrag(){this.drag=null,this.resize=null,this.range=null,window.removeEventListener(`keydown`,this.onDragKeydown)}disconnectedCallback(){super.disconnectedCallback(),window.removeEventListener(`keydown`,this.onDragKeydown)}render(){let e=this.window();if(!e||!this.resources.length)return l``;let n=[...Array(e.days).keys()].map(t=>g.addDays(e.from,t)),i=new Date,a=g.daysBetween(e.from,new Date(i.getFullYear(),i.getMonth(),i.getDate())),o=a>=0&&a<e.days,s=[],c;return this.resources.forEach(t=>{t.group&&t.group!==c&&s.push(l`<div class="group">${t.group}</div>`),c=t.group,s.push(this.renderRow(t,e,n,o?a:null))}),l`
            ${this.renderTools()}
            <span id="planning-keys" class="sr-only">${r(`planningKeys`)}</span>
            <div class="frame" tabindex="0" role="region" aria-label="${r(`planningBoard`)}" style="grid-template-columns: minmax(${8+4.5*this.attributeColumns.length}rem, ${12+4.5*this.attributeColumns.length}rem) repeat(${e.days}, minmax(2.2rem, 1fr));">
                <div class="corner"><span class="res-name">${r(`resource`)}</span>${this.attributeColumns.map(e=>l`<span class="attr">${e}</span>`)}</div>
                ${n.map((e,n)=>l`
                    <div class="day-head ${this.isWeekend(e)?`weekend`:``} ${n===a?`today`:``}">
                        <span class="dow">${e.toLocaleDateString(t(),{weekday:`short`})}</span>
                        <span class="num">${e.getDate()}</span>
                    </div>
                `)}
                ${s}
            </div>
        `}isWeekend(e){return e.getDay()===0||e.getDay()===6}renderRow(e,t,n,r){let a=100/t.days,o=this.blocks.filter(t=>t.resourceId===e.id&&t.start&&t.end),s=this.drag?.moved&&this.drag.targetResourceId===e.id?this.drag:null,c=this.pending&&h(this.pending)&&this.pending.resourceId===e.id?this.pending:null;return l`
            <div class="label" title="${e.label??``}">
                <span class="res-name">${e.icon?p(e.icon):u}${e.label}</span>
                ${this.attributeColumns.map((t,n)=>l`<span class="attr">${(e.attributes??[])[n]??``}</span>`)}
            </div>
            <div class="lane" data-resource-id="${e.id}">
                <div class="cells ${this.rangeSelectActionId?`selectable`:``}"
                     @pointerdown="${t=>this.onCellsPointerDown(t,e.id)}"
                     @pointermove="${e=>this.onCellsPointerMove(e)}"
                     @pointerup="${()=>this.onCellsPointerUp()}"
                     @pointercancel="${()=>this.endDrag()}">
                    ${n.map(e=>l`<div class="cell ${this.isWeekend(e)?`weekend`:``}"></div>`)}
                </div>
                ${r==null?u:l`<div class="today-line" style="left: ${(r+.5)*a}%;"></div>`}
                ${o.map(e=>{let n=g.daysBetween(t.from,g.parse(e.start)),r=g.daysBetween(t.from,g.parse(e.end));if(r<0||n>=t.days)return u;let o=Math.max(0,n),s=Math.min(t.days-1,r),c=this.drag?.moved&&this.drag.blockId===e.id,d=this.resize?.blockId===e.id?this.resize:null,f=d?Math.max(0,d.startIdx):o,m=d?Math.min(t.days-1,d.endIdx):s,h=e.summary??`${e.label??``} · ${e.start} → ${e.end}${e.status?` · ${e.status}`:``}`;return l`
                        <div class="block ${this.selectActionId?`clickable`:``} ${this.moveActionId?`draggable`:``} ${c?`dragging`:``}"
                             title="${h}"
                             tabindex="0" role="button"
                             aria-label="${h}"
                             aria-describedby="${this.moveActionId||this.resizeActionId?`planning-keys`:u}"
                             @keydown="${t=>this.onBlockKeydown(t,e)}"
                             @focus="${()=>{this.activeBlockId=e.id}}"
                             style="left: ${f*a}%; width: ${(m-f+1)*a}%; ${e.color?`--mateu-planning-block: ${e.color}; ${i(e.color)?`--mateu-planning-block-ink: ${i(e.color)};`:``}`:``}"
                             @dblclick="${this.openActionId?()=>this.emit(this.openActionId,{_blockId:e.id}):u}"
                             @pointerdown="${t=>this.onBlockPointerDown(t,e,n)}"
                             @pointermove="${e=>this.onBlockPointerMove(e)}"
                             @pointerup="${()=>this.onBlockPointerUp(e)}"
                             @pointercancel="${()=>this.endDrag()}"
                        >${this.resizeActionId?l`<span class="handle start"
                                @pointerdown="${t=>this.onHandlePointerDown(t,e,`start`,n,r)}"
                                @pointermove="${e=>this.onHandlePointerMove(e)}"
                                @pointerup="${e=>this.onHandlePointerUp(e)}"></span>`:u}${e.icon?p(e.icon):u}${e.label}${this.resizeActionId?l`<span class="handle end"
                                @pointerdown="${t=>this.onHandlePointerDown(t,e,`end`,n,r)}"
                                @pointermove="${e=>this.onHandlePointerMove(e)}"
                                @pointerup="${e=>this.onHandlePointerUp(e)}"></span>`:u}</div>
                    `})}
                ${this.range&&this.range.resourceId===e.id?(()=>{let{startIdx:e,endIdx:t}=_(this.range.anchorIdx,this.range.currentIdx);return l`<div class="range" style="left: ${e*a}%; width: ${(t-e+1)*a}%;"></div>`})():u}
                ${c?l`
                    <div class="ghost pending-ghost"
                         style="left: ${c.startIdx*a}%; width: ${(c.endIdx-c.startIdx+1)*a}%;"></div>
                `:u}
                ${s?l`
                    <div class="ghost"
                         style="left: ${s.targetStartIdx*a}%; width: ${Math.min(s.duration,t.days-s.targetStartIdx)*a}%;"></div>
                `:u}
            </div>
        `}};f([o({type:Array})],y.prototype,`resources`,void 0),f([o({type:Array})],y.prototype,`blocks`,void 0),f([o()],y.prototype,`from`,void 0),f([o()],y.prototype,`to`,void 0),f([o()],y.prototype,`moveActionId`,void 0),f([o()],y.prototype,`selectActionId`,void 0),f([o({type:Array})],y.prototype,`attributeColumns`,void 0),f([o()],y.prototype,`resizeActionId`,void 0),f([o()],y.prototype,`openActionId`,void 0),f([o()],y.prototype,`rangeSelectActionId`,void 0),f([a()],y.prototype,`resize`,void 0),f([a()],y.prototype,`range`,void 0),f([a()],y.prototype,`drag`,void 0),f([a()],y.prototype,`pending`,void 0),f([a()],y.prototype,`activeBlockId`,void 0),y=g=f([s(`mateu-planning-board`)],y);export{y as MateuPlanningBoard,m as nudged,h as pendingChanged,_ as rangeOf,v as resizedDays};