
import{C as e,D as t,M as n,h as r,o as i,s as a,w as o}from"./vendor-lit.js";import{lt as s,mt as c,ut as l,yt as u}from"./mateu-vaadin-aura.js";import{r as d}from"./chromeTexts.js";import{t as f}from"./uiLocale.js";var p=864e5;function m(e){let t=/^(\d{4})-(\d{2})-(\d{2})/.exec(e??``);if(!t)return null;let n=new Date(Number(t[1]),Number(t[2])-1,Number(t[3])).getTime();return isNaN(n)?null:n}function h(e){let t=(e??[]).flatMap(e=>{let t=m(e?.start),n=m(e?.end);return t==null||n==null?[]:[{task:e,start:t,end:Math.max(t,n)}]});if(!t.length)return null;let n=Math.min(...t.map(e=>e.start))-p,r=Math.max(...t.map(e=>e.end))+2*p,i=r-n;return{min:n,max:r,span:i,bars:t.map(e=>({...e,leftPct:(e.start-n)/i*100,widthPct:(e.end+p-e.start)/i*100}))}}function g(e,t){let n=new Date(e),r=new Date(t),i=(r.getFullYear()-n.getFullYear())*12+(r.getMonth()-n.getMonth())+1;return i<=18?`month`:i<=54?`quarter`:i<=360?`year`:`decade`}function _(e,t,n=g(e,t)){if(!(t>e))return[];let r=n===`month`?1:n===`quarter`?3:n===`year`?12:120,i=new Date(e),a=n===`month`?i.getMonth():n===`quarter`?i.getMonth()-i.getMonth()%3:0,o=n===`decade`?i.getFullYear()-i.getFullYear()%10:i.getFullYear(),s=new Date(o,a,1),c=[];for(;s.getTime()<t;){let i=new Date(s.getFullYear(),s.getMonth()+r,1),a=Math.max(s.getTime(),e),o=Math.min(i.getTime(),t);o>a&&c.push({label:y(s,n),from:a,to:o}),s=i}return c}var v=(e,t,n)=>n>t&&(e.to-e.from)/(n-t)>=.04;function y(e,t){switch(t){case`month`:return e.toLocaleDateString(f(),{month:`short`,year:`2-digit`});case`quarter`:return`Q${Math.floor(e.getMonth()/3)+1} '${String(e.getFullYear()).slice(-2)}`;case`year`:return String(e.getFullYear());case`decade`:return`${e.getFullYear()}s`}}var b=class extends e{constructor(...e){super(...e),this.tasks=[],this.onTaskSelectionActionId=``}selectTask(e){this.onTaskSelectionActionId&&this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:this.onTaskSelectionActionId,parameters:{_clickedTaskId:e.id}},bubbles:!0,composed:!0}))}static{this.styles=n`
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
    
        ${c}
    `}render(){let e=h(this.tasks);if(!e)return t``;let n=e.span,i=t=>(t-e.min)/n*100,a=Date.now();return t`
            <div class="frame">
                <div class="head">${d(`task`)}</div>
                <div class="head months">
                    ${_(e.min,e.max).map(r=>t`
                        <div class="month" title="${r.label}" style="width: ${(r.to-r.from)/n*100}%;">${v(r,e.min,e.max)?r.label:o}</div>
                    `)}
                </div>
                ${e.bars.map(({task:n,leftPct:c,widthPct:u})=>t`
                        <div class="label" title="${n.title}">${n.title}</div>
                        <div class="lane">
                            ${a>=e.min&&a<=e.max?t`<div class="today" style="left: ${i(a)}%;"></div>`:o}
                            <div role="${this.onTaskSelectionActionId?`button`:`img`}" tabindex=${r(l(!!this.onTaskSelectionActionId))}
                                 aria-label="${n.title}, ${n.start} to ${n.end}${n.progress?`, ${n.progress}% complete`:``}"
                                 class="bar ${this.onTaskSelectionActionId?`clickable`:``}"
                                 title="${n.title} · ${n.start} → ${n.end}${n.progress?` · ${n.progress}%`:``}"
                                 @click="${()=>this.selectTask(n)}" @keydown="${s(()=>this.selectTask(n))}"
                                 style="left: ${c}%; width: ${u}%; ${n.color?`--mateu-gantt-fill: ${n.color}; --mateu-gantt-bar: color-mix(in srgb, ${n.color} 28%, var(--lumo-base-color, #fff));`:``}">
                                <div class="fill" style="width: ${n.progress??0}%;"></div>
                            </div>
                        </div>
                    `)}
            </div>
        `}};u([i({type:Array})],b.prototype,`tasks`,void 0),u([i()],b.prototype,`onTaskSelectionActionId`,void 0),b=u([a(`mateu-gantt`)],b);export{b as MateuGantt};