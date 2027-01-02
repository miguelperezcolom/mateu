import{Gi as e,Gt as t,Mt as n,Nt as r,St as i,Vr as a,_i as o,bi as s,fi as c,gi as l,ia as u,sa as d,ta as f}from"./index-D9Nor1BK.js";var p=864e5;function m(e){let t=/^(\d{4})-(\d{2})-(\d{2})/.exec(e??``);if(!t)return null;let n=new Date(Number(t[1]),Number(t[2])-1,Number(t[3])).getTime();return isNaN(n)?null:n}function h(e){let t=(e??[]).flatMap(e=>{let t=m(e?.start),n=m(e?.end);return t==null||n==null?[]:[{task:e,start:t,end:Math.max(t,n)}]});if(!t.length)return null;let n=Math.min(...t.map(e=>e.start))-p,r=Math.max(...t.map(e=>e.end))+2*p,i=r-n;return{min:n,max:r,span:i,bars:t.map(e=>({...e,leftPct:(e.start-n)/i*100,widthPct:(e.end+p-e.start)/i*100}))}}function g(e,t){let n=new Date(e),r=new Date(t),i=(r.getFullYear()-n.getFullYear())*12+(r.getMonth()-n.getMonth())+1;return i<=18?`month`:i<=54?`quarter`:i<=360?`year`:`decade`}function _(e,t,n=g(e,t)){if(!(t>e))return[];let r=n===`month`?1:n===`quarter`?3:n===`year`?12:120,i=new Date(e),a=n===`month`?i.getMonth():n===`quarter`?i.getMonth()-i.getMonth()%3:0,o=n===`decade`?i.getFullYear()-i.getFullYear()%10:i.getFullYear(),s=new Date(o,a,1),c=[];for(;s.getTime()<t;){let i=new Date(s.getFullYear(),s.getMonth()+r,1),a=Math.max(s.getTime(),e),o=Math.min(i.getTime(),t);o>a&&c.push({label:y(s,n),from:a,to:o}),s=i}return c}var v=(e,t,n)=>n>t&&(e.to-e.from)/(n-t)>=.04;function y(e,t){switch(t){case`month`:return e.toLocaleDateString(i(),{month:`short`,year:`2-digit`});case`quarter`:return`Q${Math.floor(e.getMonth()/3)+1} '${String(e.getFullYear()).slice(-2)}`;case`year`:return String(e.getFullYear());case`decade`:return`${e.getFullYear()}s`}}var b=class extends l{constructor(...e){super(...e),this.tasks=[],this.onTaskSelectionActionId=``}selectTask(e){this.onTaskSelectionActionId&&this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:this.onTaskSelectionActionId,parameters:{_clickedTaskId:e.id}},bubbles:!0,composed:!0}))}static{this.styles=u`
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
    
        ${a}
    `}render(){let i=h(this.tasks);if(!i)return s``;let a=i.span,c=e=>(e-i.min)/a*100,l=Date.now();return s`
            <div class="frame">
                <div class="head">${e(`task`)}</div>
                <div class="head months">
                    ${_(i.min,i.max).map(e=>s`
                        <div class="month" title="${e.label}" style="width: ${(e.to-e.from)/a*100}%;">${v(e,i.min,i.max)?e.label:o}</div>
                    `)}
                </div>
                ${i.bars.map(({task:e,leftPct:a,widthPct:u})=>s`
                        <div class="label" title="${e.title}">${e.title}</div>
                        <div class="lane">
                            ${l>=i.min&&l<=i.max?s`<div class="today" style="left: ${c(l)}%;"></div>`:o}
                            <div role="${this.onTaskSelectionActionId?`button`:`img`}" tabindex=${t(r(!!this.onTaskSelectionActionId))}
                                 aria-label="${e.title}, ${e.start} to ${e.end}${e.progress?`, ${e.progress}% complete`:``}"
                                 class="bar ${this.onTaskSelectionActionId?`clickable`:``}"
                                 title="${e.title} · ${e.start} → ${e.end}${e.progress?` · ${e.progress}%`:``}"
                                 @click="${()=>this.selectTask(e)}" @keydown="${n(()=>this.selectTask(e))}"
                                 style="left: ${a}%; width: ${u}%; ${e.color?`--mateu-gantt-fill: ${e.color}; --mateu-gantt-bar: color-mix(in srgb, ${e.color} 28%, var(--lumo-base-color, #fff));`:``}">
                                <div class="fill" style="width: ${e.progress??0}%;"></div>
                            </div>
                        </div>
                    `)}
            </div>
        `}};c([f({type:Array})],b.prototype,`tasks`,void 0),c([f()],b.prototype,`onTaskSelectionActionId`,void 0),b=c([d(`mateu-gantt`)],b);export{b as MateuGantt};