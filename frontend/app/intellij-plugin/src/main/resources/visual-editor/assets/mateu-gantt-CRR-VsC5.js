import{Ai as e,At as t,Gr as n,Ii as r,Kr as i,Ni as a,Ur as o,Yr as s,bi as c,kt as l,qt as u,vr as d,yt as f}from"./index-B6bwQ-Ag.js";var p=864e5;function m(e){let t=/^(\d{4})-(\d{2})-(\d{2})/.exec(e??``);if(!t)return null;let n=new Date(Number(t[1]),Number(t[2])-1,Number(t[3])).getTime();return isNaN(n)?null:n}function h(e){let t=(e??[]).flatMap(e=>{let t=m(e?.start),n=m(e?.end);return t==null||n==null?[]:[{task:e,start:t,end:Math.max(t,n)}]});if(!t.length)return null;let n=Math.min(...t.map(e=>e.start))-p,r=Math.max(...t.map(e=>e.end))+2*p,i=r-n;return{min:n,max:r,span:i,bars:t.map(e=>({...e,leftPct:(e.start-n)/i*100,widthPct:(e.end+p-e.start)/i*100}))}}function g(e,t){let n=new Date(e),r=new Date(t),i=(r.getFullYear()-n.getFullYear())*12+(r.getMonth()-n.getMonth())+1;return i<=18?`month`:i<=54?`quarter`:i<=360?`year`:`decade`}function _(e,t,n=g(e,t)){if(!(t>e))return[];let r=n===`month`?1:n===`quarter`?3:n===`year`?12:120,i=new Date(e),a=n===`month`?i.getMonth():n===`quarter`?i.getMonth()-i.getMonth()%3:0,o=n===`decade`?i.getFullYear()-i.getFullYear()%10:i.getFullYear(),s=new Date(o,a,1),c=[];for(;s.getTime()<t;){let i=new Date(s.getFullYear(),s.getMonth()+r,1),a=Math.max(s.getTime(),e),o=Math.min(i.getTime(),t);o>a&&c.push({label:y(s,n),from:a,to:o}),s=i}return c}var v=(e,t,n)=>n>t&&(e.to-e.from)/(n-t)>=.04;function y(e,t){switch(t){case`month`:return e.toLocaleDateString(f(),{month:`short`,year:`2-digit`});case`quarter`:return`Q${Math.floor(e.getMonth()/3)+1} '${String(e.getFullYear()).slice(-2)}`;case`year`:return String(e.getFullYear());case`decade`:return`${e.getFullYear()}s`}}var b=class extends n{constructor(...e){super(...e),this.tasks=[],this.onTaskSelectionActionId=``}selectTask(e){this.onTaskSelectionActionId&&this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:this.onTaskSelectionActionId,parameters:{_clickedTaskId:e.id}},bubbles:!0,composed:!0}))}static{this.styles=a`
        :host {
            display: block;
            width: 100%;
            font-size: var(--lumo-font-size-s, .875rem);
        }
        .frame {
            display: grid;
            grid-template-columns: minmax(9rem, 14rem) 1fr;
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08));
            border-radius: var(--lumo-border-radius-l, 12px);
            overflow: hidden;
        }
        .label, .lane, .head {
            padding: .45rem .75rem;
            border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            box-sizing: border-box;
        }
        .head {
            font-weight: 600;
            color: var(--lumo-secondary-text-color, #666);
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.03));
        }
        .months {
            display: flex;
            padding: 0;
        }
        .month {
            min-width: 0;
            border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            padding: .45rem 0 .45rem .5rem;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            box-sizing: border-box;
        }
        .label {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .lane {
            position: relative;
            padding: .45rem 0;
        }
        .bar {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            height: 1.15rem;
            border-radius: .6rem;
            background: var(--mateu-gantt-bar, var(--lumo-contrast-20pct, #cbd5e1));
            overflow: hidden;
            min-width: 4px;
        }
        .bar.clickable {
            cursor: pointer;
        }
        .bar.clickable:hover {
            filter: brightness(0.94);
            box-shadow: 0 0 0 2px var(--lumo-primary-color-50pct, rgba(26,115,232,.5));
        }
        .fill {
            height: 100%;
            background: var(--mateu-gantt-fill, var(--lumo-primary-color, #1a73e8));
            border-radius: .6rem 0 0 .6rem;
        }
        .today {
            position: absolute;
            top: 0;
            bottom: 0;
            width: 2px;
            background: var(--lumo-error-color, #e11d48);
            opacity: .55;
        }
    
        ${d}
    `}render(){let e=h(this.tasks);if(!e)return s``;let n=e.span,r=t=>(t-e.min)/n*100,a=Date.now();return s`
            <div class="frame">
                <div class="head">${c(`task`)}</div>
                <div class="head months">
                    ${_(e.min,e.max).map(t=>s`
                        <div class="month" title="${t.label}" style="width: ${(t.to-t.from)/n*100}%;">${v(t,e.min,e.max)?t.label:i}</div>
                    `)}
                </div>
                ${e.bars.map(({task:n,leftPct:o,widthPct:c})=>s`
                        <div class="label" title="${n.title}">${n.title}</div>
                        <div class="lane">
                            ${a>=e.min&&a<=e.max?s`<div class="today" style="left: ${r(a)}%;"></div>`:i}
                            <div role="${this.onTaskSelectionActionId?`button`:`img`}" tabindex=${u(t(!!this.onTaskSelectionActionId))}
                                 aria-label="${n.title}, ${n.start} to ${n.end}${n.progress?`, ${n.progress}% complete`:``}"
                                 class="bar ${this.onTaskSelectionActionId?`clickable`:``}"
                                 title="${n.title} · ${n.start} → ${n.end}${n.progress?` · ${n.progress}%`:``}"
                                 @click="${()=>this.selectTask(n)}" @keydown="${l(()=>this.selectTask(n))}"
                                 style="left: ${o}%; width: ${c}%; ${n.color?`--mateu-gantt-fill: ${n.color}; --mateu-gantt-bar: color-mix(in srgb, ${n.color} 28%, var(--lumo-base-color, #fff));`:``}">
                                <div class="fill" style="width: ${n.progress??0}%;"></div>
                            </div>
                        </div>
                    `)}
            </div>
        `}};o([e({type:Array})],b.prototype,`tasks`,void 0),o([e()],b.prototype,`onTaskSelectionActionId`,void 0),b=o([r(`mateu-gantt`)],b);export{b as MateuGantt};