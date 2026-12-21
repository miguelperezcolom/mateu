
import{C as e,D as t,M as n,a as r,o as i,s as a,w as o}from"./vendor-lit.js";import{t as s}from"./expression.js";import{i as c,r as l}from"./chromeTexts.js";import{Pt as u}from"./mateu-vaadin-aura.js";var d=`\0`,f=(e,t)=>`${e}${d}${t}`,p=e=>{let t=e.indexOf(d);return{rowId:e.slice(0,t),columnId:e.slice(t+1)}},m=()=>({cells:new Set}),h=e=>e===`cell`||e===`range`||e===`rowRange`?e:`none`,g=(e,t)=>e.rows.includes(t.rowId)&&e.columns.includes(t.columnId)&&!e.disabled?.has(f(t.rowId,t.columnId)),_=(e,t)=>{let n=new Set;for(let r of t)g(e,p(r))&&n.add(r);return n},v=(e,t,n,r)=>h(t)===`none`?m():g(e,r)?{cells:new Set([f(r.rowId,r.columnId)]),anchor:r}:n,y=(e,t,n,r)=>{if(h(t)===`none`)return m();if(!g(e,r))return n;let i=f(r.rowId,r.columnId),a=new Set(n.cells);return a.has(i)?a.delete(i):a.add(i),{cells:a,anchor:r}},b=(e,t,n,r)=>{let i=e.rows.indexOf(n.rowId),a=e.rows.indexOf(r.rowId),o=e.columns.indexOf(n.columnId),s=e.columns.indexOf(r.columnId);if(i<0||a<0||o<0||s<0)return[];let c=[];if(t===`range`){for(let t=Math.min(i,a);t<=Math.max(i,a);t++)for(let n=Math.min(o,s);n<=Math.max(o,s);n++)c.push(f(e.rows[t],e.columns[n]));return c}let l=e.columns.length,u=i*l+o,d=a*l+s;for(let t=Math.min(u,d);t<=Math.max(u,d);t++)c.push(f(e.rows[Math.floor(t/l)],e.columns[t%l]));return c},x=(e,t,n,r)=>{let i=h(t);return i===`none`?m():i===`cell`?y(e,i,n,r):n.anchor?!e.rows.includes(r.rowId)||!e.columns.includes(r.columnId)?n:{cells:_(e,b(e,i,n.anchor,r)),anchor:n.anchor}:v(e,i,n,r)},S=(e,t,n,r,i)=>{let a=h(t);return a===`cell`?v(e,a,n,r):x(e,a,v(e,a,n,r),i)},C=(e,t)=>{let n=[];for(let r of e.rows){let i=e.columns.filter(n=>t.cells.has(f(r,n))&&!e.disabled?.has(f(r,n)));i.length&&n.push({rowId:r,columnIds:i})}return n},w=e=>{let t=new Set;if(Array.isArray(e))for(let n of e){let e=n?.rowId,r=n?.columnIds;if(typeof e==`string`&&Array.isArray(r))for(let n of r)typeof n==`string`&&t.add(f(e,n))}return{cells:t}},T=e=>e.reduce((e,t)=>e+t.columnIds.length,0),E=/^-?\d+$/,D=/^-?(\d+(\.\d*)?|\.\d+)$/,O=(e,t)=>{let n=(t??``).trim();if(n===``)return{ok:!0,value:n};let r=e?.type??`text`;if(r!==`integer`&&r!==`number`)return{ok:!0,value:n};if(!(r===`integer`?E:D).test(n))return{ok:!1,value:n};let i=Number(n);return e?.min!=null&&i<e.min||e?.max!=null&&i>e.max?{ok:!1,value:n}:{ok:!0,value:n}},k=(e,t)=>t.editor??e.editor??null,A=(e,t,n,r)=>{let i=e[n],a=t[r];if(!i||!a||!i.editable||a.past)return!1;let o=i.cells?.[r];return!o?.disabled&&!o?.past},j=(e,t,n,r,i)=>{let a={...e,[t]:{...e[t]??{}}};return r===(i??``)?delete a[t][n]:a[t][n]=r,Object.keys(a[t]).length||delete a[t],a},M=e=>{let t=(e??``).split(/\r?\n/);return t.length&&t[t.length-1]===``&&t.pop(),t.map(e=>e.split(`	`))},N=(e,t,n,r,i,a=()=>``)=>{let o=e.findIndex(e=>e.id===n.rowId),s=t.findIndex(e=>e.id===n.columnId);if(o<0||s<0)return i;let c=i;return M(r).forEach((n,r)=>n.forEach((n,i)=>{let l=o+r,u=s+i;if(l>=e.length||u>=t.length||!A(e,t,l,u))return;let d=O(k(e[l],t[u]),n);d.ok&&(c=j(c,e[l].id,t[u].id,d.value,a(l,u)))})),c},P=e=>{let t=(e??``).trim();return D.test(t)?Number(t):t},F=(e,t,n,r,i=``)=>{for(let a of e??[])if(a?.when)try{if(s(a.when,{value:P(t),row:n,column:r}))return a.tone??i}catch{}return i},I=(e,t)=>{let n=(t??``).trim().toLowerCase(),r=new Set,i=e=>{r.add(e.id),(e.children??[]).forEach(i)},a=e=>{if(!n||[e.label,...Object.values(e.attributes??{})].some(e=>(e??``).toLowerCase().includes(n)))return i(e),!0;let t=!1;for(let n of e.children??[])a(n)&&(t=!0);return t&&r.add(e.id),t};return e.forEach(a),r},L=(e,t,n={})=>{let r=[],i=n.keep??null,a=n.collapsedRows??new Set;for(let n of e.sections??[]){let e=!!n.title,o=n.rows??[];if(i&&!o.some(e=>i.has(e.id)))continue;let s=e&&!i&&t.has(n.id);if(e&&r.push({kind:`section`,id:n.id,title:n.title,header:n.header,collapsed:s}),s)continue;let c=(t,o)=>{if(i&&!i.has(t.id))return;let s=!!t.children?.length,l=s&&(!!i||!a.has(t.id));if(r.push({kind:`row`,row:t,sectionId:n.id,indented:e,depth:o,hasChildren:s,expanded:l}),l)for(let e of t.children)c(e,o+1)};for(let e of o)c(e,0)}return r},R=e=>new Set((e.sections??[]).filter(e=>e.title&&e.collapsed).map(e=>e.id)),z=e=>{let t=new Set,n=e=>{e.collapsed&&e.children?.length&&t.add(e.id),(e.children??[]).forEach(n)};for(let t of e.sections??[])(t.rows??[]).forEach(n);return t},B=e=>{let t=e.columns??[];if(!t.some(e=>e.group))return[];let n=[];for(let e of t){let t=e.group??``,r=n[n.length-1];r&&r.label===t?r.span++:n.push({label:t,span:1})}return n},V=new Set([`info`,`success`,`warning`,`danger`,`neutral`]),H=(e,t)=>e&&V.has(e)?e:t&&V.has(t)?t:``,U={star:`★`,lock:`🔒`,unlock:`🔓`,check:`✓`,ok:`✓`,warning:`⚠`,alert:`⚠`,info:`ⓘ`,flag:`⚑`,close:`✕`,cross:`✕`,x:`✕`,dot:`•`,circle:`●`,heart:`♥`,bolt:`⚡`,clock:`⏱`},W=e=>e?U[e.toLowerCase().replace(/^vaadin:/,``)]??e:``,G=(e,t,n,r,i=!1)=>`${e}, ${t}: ${n}${r?`, ${r}`:``}${i?`, ${l(`matrixChanged`)}`:``}`,K=(e,t,n,r=320)=>{let i=Math.floor(n-e-t);return i>=r?i:Math.max(r,Math.min(576,Math.floor(n-t-96)))},q=e=>e.length>12,J=13,Y=e=>e.length>=J&&e.every(e=>e.length<=12&&/^\S+ \S+$/.test(e)),X=class extends e{constructor(...e){super(...e),this.collapsed=new Set,this.collapsedRows=new Set,this.selection=m(),this.filterText=``,this.localEdits={},this.shape={rows:[],columns:[]},this.visibleRows=[],this.focusAfterRender=!1,this.stopDrag=()=>this.endDrag(),this.fit=()=>this.fitHeight()}connectedCallback(){super.connectedCallback(),window.addEventListener(`pointerup`,this.stopDrag),window.addEventListener(`resize`,this.fit),typeof ResizeObserver<`u`&&(this.resizes=new ResizeObserver(this.fit),this.resizes.observe(this))}disconnectedCallback(){window.removeEventListener(`pointerup`,this.stopDrag),window.removeEventListener(`resize`,this.fit),this.resizes?.disconnect(),super.disconnectedCallback()}pageTop(e){let t=e.getBoundingClientRect().top+window.scrollY,n=this.assignedSlot??this.parentNode;for(;n;)n instanceof Element&&n!==document.scrollingElement&&n.scrollTop&&(t+=n.scrollTop),n=n instanceof ShadowRoot?n.host:(n instanceof Element?n.assignedSlot:null)??n.parentNode;return t}fitHeight(){let e=this.renderRoot?.querySelector(`.scroller`);if(!e)return;let t=this.renderRoot.querySelector(`.legend`),n=24+(t?t.offsetHeight+8:0)+(this.selecting?48:0),r=`${K(this.pageTop(e),n,window.innerHeight)}px`;e.style.maxHeight!==r&&(e.style.maxHeight=r)}willUpdate(e){if(e.has(`grid`)&&this.grid&&!this.seenGrid){this.collapsed=R(this.grid),this.collapsedRows=z(this.grid);let e=this.state?.[this.key(`selection`)];e&&(this.selection=w(e))}e.has(`grid`)&&(this.seenGrid=this.grid,this.editing=void 0),this.toggleAttribute(`has-attributes`,!!this.grid?.attributeColumns?.length),this.toggleAttribute(`selecting`,this.selecting),this.toggleAttribute(`dense`,(this.grid?.columns?.length??0)>=J)}key(e){return`${this.gridId??`matrix`}_${e}`}get mode(){return this.grid?.selection??`none`}get selecting(){let e=this.mode;return e===`cell`||e===`range`||e===`rowRange`}get batch(){return this.grid?.editMode===`batch`}get edits(){if(!this.batch)return{};if(!this.state)return this.localEdits;let e=this.state[this.key(`edits`)];return e&&typeof e==`object`?e:{}}writeEdits(e){this.state||(this.localEdits=e),this.dispatchEvent(new CustomEvent(`value-changed`,{detail:{fieldId:this.key(`edits`),value:e},bubbles:!0,composed:!0}))}setSelection(e,t=!0){this.selection=e,t&&this.publishSelection()}publishSelection(){let e=C(this.shape,this.selection);this.dispatchEvent(new CustomEvent(`value-changed`,{detail:{fieldId:this.key(`selection`),value:e,seed:!0,replace:!0},bubbles:!0,composed:!0})),this.grid?.selectionActionId&&this.runAction(this.grid.selectionActionId,{_selection:e})}entries(){return C(this.shape,this.selection)}endDrag(){this.dragFrom&&(this.dragFrom=void 0,this.publishSelection())}onPointerDown(e,t){!this.selecting||e.button>0||(e.shiftKey?this.setSelection(x(this.shape,this.mode,this.selection,t)):e.ctrlKey||e.metaKey?this.setSelection(y(this.shape,this.mode,this.selection,t)):(this.dragFrom=t,this.selection=v(this.shape,this.mode,this.selection,t)))}onPointerEnter(e){this.dragFrom&&(this.selection=S(this.shape,this.mode,this.selection,this.dragFrom,e))}clearSelection(){this.setSelection(m())}runAction(e,t){this.dispatchEvent(new CustomEvent(`action-requested`,{detail:{actionId:e,parameters:t},bubbles:!0,composed:!0}))}dispatch(e,t,n,r){let i=this.grid?.columns?.[n];this.runAction(e,{_rowId:t,_columnId:i?.id,_value:r})}toggle(e){let t=new Set(this.collapsed);t.has(e)?t.delete(e):t.add(e),this.collapsed=t}toggleRow(e){let t=new Set(this.collapsedRows);t.has(e)?t.delete(e):t.add(e),this.collapsedRows=t}canEdit(e,t){let n=this.grid;return!n.editActionId&&!this.batch?!1:A(this.visibleRows,n.columns??[],e,t)}displayed(e,t){let n=this.grid?.columns?.[t];return(n?this.edits[e.id]?.[n.id]:void 0)??e.cells?.[t]?.value??``}startEdit(e,t,n){this.editing={rowId:e.id,columnIndex:t,draft:n??this.displayed(e,t),invalid:!1,typed:n!==void 0}}commit(e,t,n){if(!this.editing)return!0;let r=this.grid,i=r.columns[t],a=O(k(e,i),n);if(!a.ok)return this.editing={...this.editing,draft:n,invalid:!0},!1;this.editing=void 0;let o=e.cells?.[t]?.value??``;if(this.batch){let t=j(this.edits,e.id,i.id,a.value,o);JSON.stringify(t)!==JSON.stringify(this.edits)&&this.writeEdits(t)}else a.value!==o&&r.editActionId&&this.dispatch(r.editActionId,e.id,t,a.value);return!0}onEditorKey(e,t,n,r){let i=e.target;e.key===`Enter`?(e.preventDefault(),this.commit(t,r,i.value)&&this.moveFocus(n+1,r)):e.key===`Tab`&&!e.shiftKey?(e.preventDefault(),this.commit(t,r,i.value)&&this.moveFocus(n,r+1)):e.key===`Escape`&&(e.preventDefault(),e.stopPropagation(),this.editing=void 0,this.moveFocus(n,r)),e.stopPropagation()}onEditorBlur(e,t,n){this.editing&&this.editing.rowId===e.id&&this.editing.columnIndex===t&&(this.commit(e,t,n.value)||(this.editing=void 0))}onPaste(e){if(!this.batch||this.editing)return;let t=e.clipboardData?.getData(`text/plain`)??e.clipboardData?.getData?.(`text`)??``;if(!t)return;let n=this.entries()[0],r=n?{rowId:n.rowId,columnId:n.columnIds[0]}:this.focusCell;if(!r)return;e.preventDefault();let i=this.grid.columns??[],a=N(this.visibleRows,i,r,t,this.edits,(e,t)=>this.visibleRows[e]?.cells?.[t]?.value??``);JSON.stringify(a)!==JSON.stringify(this.edits)&&this.writeEdits(a)}moveFocus(e,t){let n=this.grid?.columns??[],r=Math.max(0,Math.min(e,this.visibleRows.length-1)),i=Math.max(0,Math.min(t,n.length-1)),a=this.visibleRows[r],o=n[i];a&&o&&(this.focusCell={rowId:a.id,columnId:o.id},this.focusAfterRender=!0)}onCellKey(e,t,n,r){let i=this.grid,a=i.columns[r],o={rowId:t.id,columnId:a.id},s={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key];if(s){e.preventDefault();let t=Math.max(0,Math.min(n+s[0],this.visibleRows.length-1)),a=Math.max(0,Math.min(r+s[1],i.columns.length-1));this.moveFocus(t,a),e.shiftKey&&this.selecting&&this.focusCell&&this.setSelection(x(this.shape,this.mode,this.selection,this.focusCell));return}if(e.key===` `&&this.selecting){e.preventDefault(),this.setSelection((e.ctrlKey||e.metaKey?y:v)(this.shape,this.mode,this.selection,o));return}if(e.key===`Escape`&&this.selecting&&this.selection.cells.size){e.preventDefault(),this.clearSelection();return}let c=this.canEdit(n,r);(e.key===`Enter`||e.key===`F2`)&&c?(e.preventDefault(),this.startEdit(t,r)):e.key===`Enter`&&t.cells?.[r]?.link&&i.cellActionId?(e.preventDefault(),this.dispatch(i.cellActionId,t.id,r,t.cells[r].value??``)):c&&e.key.length===1&&e.key!==` `&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&(e.preventDefault(),this.startEdit(t,r,e.key))}updated(e){this.fitHeight();let t=this.renderRoot.querySelector(`td.editing input`);if(t){if(this.shadowRoot?.activeElement!==t&&t.focus(),e.has(`editing`)&&e.get(`editing`)===void 0)try{this.editing?.typed?t.setSelectionRange(t.value.length,t.value.length):t.select()}catch{}}else if(this.focusAfterRender&&this.focusCell){this.focusAfterRender=!1;let e=this.visibleRows.findIndex(e=>e.id===this.focusCell.rowId),t=(this.grid?.columns??[]).findIndex(e=>e.id===this.focusCell.columnId);this.renderRoot.querySelector(`td[data-r="${e}"][data-c="${t}"]`)?.focus()}}renderEditor(e,n,r,i,a,s){let c=k(e,this.grid.columns[r]),u=c?.type===`integer`||c?.type===`number`,d=this.editing;return t`<td class="cell ${a} ${s} editing" role="gridcell" aria-label="${i}" data-r="${n}" data-c="${r}">
            <input type="${u?`number`:`text`}" aria-label="${i}" .value="${d.draft}"
                min="${u&&c?.min!=null?c.min:o}"
                max="${u&&c?.max!=null?c.max:o}"
                step="${u?c?.step??(c?.type===`integer`?1:`any`):o}"
                aria-invalid="${d.invalid?`true`:`false`}"
                title="${d.invalid?l(`matrixInvalidValue`):o}"
                @input="${e=>{this.editing={...this.editing,draft:e.target.value,invalid:!1}}}"
                @keydown="${t=>this.onEditorKey(t,e,n,r)}"
                @blur="${t=>this.onEditorBlur(e,r,t.target)}" /></td>`}renderCell(e,n,r,i){let a=this.grid,s=e.cells?.[r]??{},c=a.columns[r],l={rowId:e.id,columnId:c.id},u=f(e.id,c.id),d=this.edits,p=this.editing&&this.editing.rowId===e.id&&this.editing.columnIndex===r,m=!!d[e.id]&&c.id in d[e.id],h=s.disabled?``:p?this.editing.draft:this.displayed(e,r),g=H((s.disabled?``:F(a.toneRules,h,e.id,c.id,``))||s.tone,c.tone),_=!s.disabled&&s.mark&&V.has(s.mark)?`mark-${s.mark}`:``,v=G(e.label??``,c.label??c.id,h,s.tooltip,m);if(p)return this.renderEditor(e,n,r,v,g,_);let y=!s.disabled&&this.canEdit(n,r),b=!!(s.past||c.past),x=this.selection.cells.has(u),S=this.focusCell?this.focusCell.rowId===e.id&&this.focusCell.columnId===c.id:i?.rowId===e.id&&i.columnId===c.id,C=this.selecting?S?`0`:`-1`:y?`0`:o,w=[`cell`,g,_,y?`editable`:``,b?`past`:``,s.disabled?`disabled`:``,x?`selected`:``,m?`changed`:``,s.icon&&!h?`icon-only`:``].filter(Boolean).join(` `),T=!s.disabled&&s.icon?t`<span class="icon" aria-hidden="true">${W(s.icon)}</span>`:o,E=s.link&&a.cellActionId&&!s.disabled?t`<button class="link" type="button" tabindex="${this.selecting?`-1`:o}" aria-label="${v}"
                @click="${()=>this.dispatch(a.cellActionId,e.id,r,s.value??``)}">${T}${h}</button>`:t`${T}<span class="value">${h}</span>`;return t`<td class="${w}" role="gridcell" data-r="${n}" data-c="${r}"
            tabindex="${C}"
            aria-label="${v}"
            aria-selected="${this.selecting?x?`true`:`false`:o}"
            aria-disabled="${s.disabled?`true`:o}"
            aria-readonly="${a.editActionId||this.batch?y?`false`:`true`:o}"
            title="${s.tooltip??o}"
            @focusin="${()=>{this.focusCell=l}}"
            @pointerdown="${e=>this.onPointerDown(e,l)}"
            @pointerenter="${()=>this.onPointerEnter(l)}"
            @dblclick="${y?()=>this.startEdit(e,r):o}"
            @keydown="${t=>this.onCellKey(t,e,n,r)}">${E}</td>`}renderSelectionBar(){if(!this.selecting)return o;let e=this.entries(),n=T(e);return n?t`<div class="selection-bar" role="toolbar" aria-label="${l(`matrixSelection`)}">
            <span class="count">${c(`matrixSelectedCount`,{count:n})}</span>
            ${(this.grid?.selectionActions??[]).map(n=>t`<button type="button" class="bar-action"
                @click="${()=>this.runAction(n.actionId,{_selection:e})}">${n.icon?t`<span class="icon" aria-hidden="true">${W(n.icon)}</span>`:o}${n.label??n.actionId}</button>`)}
            <button type="button" class="bar-clear" @click="${()=>this.clearSelection()}">${l(`matrixClearSelection`)}</button>
        </div>`:o}renderLegend(){let e=this.grid?.legend??[];return e.length?t`<ul class="legend" aria-label="${l(`matrixLegend`)}">
            ${e.map(e=>{let n=e.tone&&V.has(e.tone)?e.tone:`neutral`;return t`<li><span class="swatch ${e.kind===`mark`?`ring mark-${n}`:n}" aria-hidden="true"></span>${e.label??``}</li>`})}
        </ul>`:o}render(){let e=this.grid;if(!e)return o;let n=e.columns??[],r=e.attributeColumns??[],i=B(e),a=(e.sections??[]).flatMap(e=>e.rows??[]),s=e.rowFilter&&this.filterText.trim()?I(a,this.filterText):null,c=L(e,this.collapsed,{collapsedRows:this.collapsedRows,keep:s}),u=c.filter(e=>e.kind===`row`);this.visibleRows=u.map(e=>e.row);let d=new Set;for(let e of this.visibleRows)n.forEach((t,n)=>{e.cells?.[n]?.disabled&&d.add(f(e.id,t.id))});this.shape={rows:this.visibleRows.map(e=>e.id),columns:n.map(e=>e.id),disabled:d};let p=this.visibleRows.length&&n.length?{rowId:this.visibleRows[0].id,columnId:n[0].id}:void 0,m=Y(n.map(e=>e.label??e.id)),h=e=>m?e.split(` `).map((e,n)=>t`${n?` `:o}<span class="stacked">${e}</span>`):e,g=e.addColumnActionId?t`<th class="add-column" role="columnheader" rowspan="${i.length?2:o}"><button type="button" class="add"
                    aria-label="${e.addColumnLabel??l(`matrixAddColumn`)}" title="${e.addColumnLabel??l(`matrixAddColumn`)}"
                    @click="${()=>this.runAction(e.addColumnActionId,{})}">+</button></th>`:o,_=e=>t`${r.map((n,r)=>t`<td class="${e} attr" style="left: calc(12rem + ${r*8}rem)"></td>`)}`,v=n.length+ +!!e.addColumnActionId,y=new Map(u.map((e,t)=>[e,t]));return t`
            ${e.rowFilter?t`<div class="filter"><input type="text" class="row-filter"
                aria-label="${l(`matrixFilterRows`)}" placeholder="${l(`matrixFilterRows`)}"
                .value="${this.filterText}" @input="${e=>{this.filterText=e.target.value}}" /></div>`:o}
            <div class="scroller">
                <table role="grid" aria-label="${e.rowHeaderLabel??l(`matrixGrid`)}"
                    aria-multiselectable="${this.selecting?`true`:o}"
                    @paste="${e=>this.onPaste(e)}">
                    <thead>
                        ${i.length?t`<tr role="row">
                            <th class="corner" role="columnheader" rowspan="2">${e.rowHeaderLabel??``}</th>
                            ${r.map((e,n)=>t`<th class="attr" role="columnheader" rowspan="2" style="left: calc(12rem + ${n*8}rem)">${e.label??e.id}</th>`)}
                            ${i.map(e=>t`<th class="group" colspan="${e.span}">${e.label}</th>`)}
                            ${g}
                        </tr>`:o}
                        <tr role="row">
                            ${i.length?o:t`<th class="corner" role="columnheader">${e.rowHeaderLabel??``}</th>`}
                            ${i.length?o:r.map((e,n)=>t`<th class="attr" role="columnheader" style="left: calc(12rem + ${n*8}rem)">${e.label??e.id}</th>`)}
                            ${n.map(e=>t`<th class="col ${H(null,e.tone)} ${e.past?`past`:``} ${q(e.label??e.id)?`long`:``}" role="columnheader" scope="col">${h(e.label??e.id)}</th>`)}
                            ${i.length?o:g}
                        </tr>
                    </thead>
                    <tbody>
                        ${c.map(i=>i.kind===`section`?t`<tr class="section" role="row"><th scope="rowgroup" class="rowhead" role="rowheader">
                                    <button type="button" class="toggle" aria-expanded="${i.collapsed?`false`:`true`}"
                                            @click="${()=>this.toggle(i.id)}"><span class="chevron" aria-hidden="true">${i.collapsed?`▸`:`▾`}</span>${i.title}</button>${i.header?t`<span class="section-header">${i.header}</span>`:o}
                                </th>${_(`cell section-cell`)}${Array.from({length:v},()=>t`<td class="cell section-cell"></td>`)}</tr>`:t`<tr class="${[i.row.emphasis?`emphasis`:``,i.depth>0?`child`:``].filter(Boolean).join(` `)}" role="row">
                                    <th scope="row" role="rowheader" class="rowhead ${i.indented?`indented`:``}"
                                        style="padding-inline-start: calc(${i.indented?1.6:.6}rem + ${i.depth*1.2}rem)">${i.hasChildren?t`<button type="button" class="toggle row-toggle" aria-expanded="${i.expanded?`true`:`false`}"
                                                @click="${()=>this.toggleRow(i.row.id)}"><span class="chevron" aria-hidden="true">${i.expanded?`▾`:`▸`}</span>${i.row.label}</button>`:i.row.label}</th>
                                    ${r.map((e,n)=>t`<td class="attr" role="gridcell" style="left: calc(12rem + ${n*8}rem)">${i.row.attributes?.[e.id]??``}</td>`)}
                                    ${n.map((e,t)=>this.renderCell(i.row,y.get(i),t,p))}
                                    ${e.addColumnActionId?t`<td class="cell add-cell"></td>`:o}
                                </tr>`)}
                    </tbody>
                </table>
            </div>
            ${this.renderSelectionBar()}
            ${this.renderLegend()}
        `}static{this.styles=n`
        :host { display: block; max-width: 100%; }
        /* --mateu-compact (1 in the compact density, app-wide or @Compact) tightens cells and rows */
        :host { --_pad-block: calc(0.4rem - 0.25rem * var(--mateu-compact, 0)); --_pad-inline: calc(0.6rem - 0.3rem * var(--mateu-compact, 0));
            --_col-min: calc(5.7rem - 3.45rem * var(--mateu-compact, 0));
            --_info: light-dark(#d5e8f8, #1d3f5e); --_success: light-dark(#d3edda, #1c4a2b); /* design-token-ok: fills whose contrast is tested in both themes */
            --_warning: light-dark(#f7d98b, #6b4a00); --_danger: light-dark(#c62f2b, #cc3a35); --_on-danger: #fff; } /* design-token-ok: as above */
        .scroller { overflow: auto; box-sizing: border-box; width: fit-content; max-width: 100%; max-height: 36rem; border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); border-radius: var(--lumo-border-radius-m, 6px); }
        /* a calendar: its days share the page, down to what their figures need; compact rows are 24px high */
        :host([dense]) { --_col-min: calc(2.25rem - 0.25rem * var(--mateu-compact, 0)); --_pad-inline: calc(0.4rem - 0.1rem * var(--mateu-compact, 0)); }
        :host([dense]) .scroller, :host([dense]) table { width: 100%; }
        table { border-collapse: separate; border-spacing: 0; font-size: var(--lumo-font-size-s, 0.875rem); color: var(--lumo-body-text-color, #1a1a1a); }
        th, td { padding: var(--_pad-block) var(--_pad-inline); border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); white-space: nowrap; background-color: var(--lumo-base-color, #fff); }
        td, th.rowhead { line-height: calc(1.55em - 0.2em * var(--mateu-compact, 0)); }
        /* the whole head sticks: its two rows keep their own heights whatever the density or wrapping */
        thead { position: sticky; top: 0; z-index: 3; }
        thead th { font-weight: 600; text-align: end; }
        thead th.group { text-align: start; }
        /* a heading may break at its spaces, so a day column is as wide as its figures */
        thead th.col { white-space: normal; vertical-align: bottom; line-height: 1.2; }
        thead th.col .stacked { display: block; }
        thead th.col.long { min-width: 6rem; }
        th.corner, th.rowhead { position: sticky; left: 0; z-index: 1; text-align: start; min-width: 8rem; }
        :host([has-attributes]) th.corner, :host([has-attributes]) th.rowhead { width: 12rem; min-width: 12rem; max-width: 12rem; overflow: hidden; text-overflow: ellipsis; box-sizing: border-box; }
        th.corner { z-index: 3; }
        th.attr, td.attr { position: sticky; z-index: 1; width: 8rem; min-width: 8rem; max-width: 8rem; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; text-align: start; }
        thead th.attr { z-index: 3; }
        th.rowhead.indented { font-weight: 500; }
        .section-header { margin-inline-start: 0.75rem; font-weight: 400; color: var(--lumo-secondary-text-color, #555); }
        td.cell, th.col { min-width: var(--_col-min); box-sizing: border-box; }
        td.cell { text-align: end; }
        :host([selecting]) .scroller { user-select: none; -webkit-user-select: none; }
        :host([selecting]) td.editing input { user-select: text; -webkit-user-select: text; }
        tr.emphasis td, tr.emphasis th { font-weight: 700; }
        tr.section th, tr.section td { background-color: var(--lumo-contrast-5pct, #f5f5f5); }
        tr.child th, tr.child td { background-image: linear-gradient(var(--lumo-contrast-5pct, rgba(0,0,0,.04)), var(--lumo-contrast-5pct, rgba(0,0,0,.04))); }
        .toggle { font: inherit; font-weight: 600; background: none; border: 0; padding: 0; cursor: pointer; color: inherit; display: inline-flex; align-items: center; gap: 0.4rem; min-height: 24px;
            /* a 24px target inside a row that is no taller than the others */
            margin-block: calc(-1 * var(--_pad-block)); }
        .row-toggle { font-weight: inherit; }
        .chevron { width: 1em; }
        .link { font: inherit; background: none; border: 0; padding: 0; cursor: pointer; color: var(--lumo-primary-text-color, #0b6bcb); text-decoration: underline; }
        .icon { margin-inline-end: 0.25rem; }
        td.icon-only { text-align: center; }
        td.icon-only .icon { margin-inline-end: 0; }
        td.editable { cursor: text; box-shadow: inset 0 -2px 0 var(--lumo-contrast-20pct, rgba(0,0,0,.2)); }
        /* the editor takes the cell's width: opening it never moves the columns */
        td.editing { padding: 0; }
        td.editing input { width: 100%; min-width: 0; box-sizing: border-box; padding: var(--_pad-block) 0.15rem; border: 0; margin: 0; background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
            font: inherit; text-align: end; appearance: textfield; -moz-appearance: textfield; }
        td.editing input::-webkit-inner-spin-button, td.editing input::-webkit-outer-spin-button { appearance: none; margin: 0; }
        td.editing input[aria-invalid="true"] { outline: 2px solid var(--lumo-error-color, #c62828); }
        td.past, th.past { color: var(--lumo-secondary-text-color, rgba(0,0,0,.69)); background-color: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }
        td.disabled { background-color: var(--lumo-contrast-10pct, rgba(0,0,0,.08)); }
        td.changed .value { font-style: italic; }
        td.changed::after { content: '•'; margin-inline-start: 0.2rem; color: var(--lumo-primary-color, #0b6bcb); }
        td.selected { outline: 2px solid var(--lumo-primary-color, #0b6bcb); outline-offset: -2px;
            background-image: linear-gradient(var(--lumo-primary-color-10pct, rgba(11,107,203,.12)), var(--lumo-primary-color-10pct, rgba(11,107,203,.12))); }
        button:focus-visible, td.cell:focus-visible { outline: 2px solid var(--lumo-primary-color, #0b6bcb); outline-offset: -2px; }
        .info { background-color: var(--_info); }
        .success { background-color: var(--_success); }
        .warning { background-color: var(--_warning); }
        /* the strongest state (closed, below zero): 3:1 against an open cell in light and in dark */
        .danger { background-color: var(--_danger); color: var(--_on-danger); }
        .danger .link { color: inherit; }
        .danger.changed::after { color: inherit; }
        td.danger.selected { outline-color: var(--_on-danger); box-shadow: 0 0 0 1px var(--lumo-primary-color, #0b6bcb); }
        .neutral { background-color: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }
        /* the MARK: an inset ring over the fill, both visible at once */
        .mark-info { box-shadow: inset 0 0 0 2px var(--lumo-primary-color, rgb(0, 110, 200)); }
        .mark-success { box-shadow: inset 0 0 0 2px var(--lumo-success-color, rgb(30, 140, 60)); }
        .mark-warning { box-shadow: inset 0 0 0 2px var(--lumo-warning-color, rgb(220, 140, 0)); }
        .mark-danger { box-shadow: inset 0 0 0 2px var(--lumo-error-color, rgb(200, 40, 30)); }
        .mark-neutral { box-shadow: inset 0 0 0 2px var(--lumo-contrast-50pct, rgba(0,0,0,.5)); }
        .filter { margin-block-end: 0.5rem; }
        .row-filter { font: inherit; padding: 0.3rem 0.5rem; min-width: 14rem; border: 1px solid var(--lumo-contrast-30pct, rgba(0,0,0,.3)); border-radius: var(--lumo-border-radius-s, 4px); background: var(--lumo-base-color, #fff); color: inherit; }
        /* always in view: it sticks to the bottom of the window while any of the grid is on screen */
        .selection-bar { position: sticky; bottom: 0; z-index: 4; box-sizing: border-box; min-height: 2.5rem; margin-block-start: 0.5rem; display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; margin-block-end: 0.5rem; padding: 0.35rem 0.6rem;
            border-radius: var(--lumo-border-radius-m, 6px); 
            background: linear-gradient(var(--lumo-primary-color-10pct, rgba(11,107,203,.1)), var(--lumo-primary-color-10pct, rgba(11,107,203,.1))), var(--lumo-base-color, #fff); }
        .selection-bar .count { font-weight: 600; margin-inline-end: 0.5rem; }
        .selection-bar button, .add { font: inherit; cursor: pointer; padding: 0.2rem 0.6rem; border-radius: var(--lumo-border-radius-s, 4px);
            border: 1px solid var(--lumo-contrast-30pct, rgba(0,0,0,.3)); background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a); }
        th.add-column { text-align: center; }
        .legend { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; list-style: none; padding: 0; margin: 0.5rem 0 0; font-size: var(--lumo-font-size-s, 0.875rem); }
        .legend li { display: inline-flex; align-items: center; gap: 0.4rem; }
        .swatch { display: inline-block; width: 1rem; height: 1rem; border-radius: 3px; border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); }
        .swatch.ring { background: transparent; }
    `}};u([i({attribute:!1})],X.prototype,`grid`,void 0),u([i({attribute:!1})],X.prototype,`gridId`,void 0),u([i({attribute:!1})],X.prototype,`state`,void 0),u([r()],X.prototype,`collapsed`,void 0),u([r()],X.prototype,`collapsedRows`,void 0),u([r()],X.prototype,`editing`,void 0),u([r()],X.prototype,`selection`,void 0),u([r()],X.prototype,`focusCell`,void 0),u([r()],X.prototype,`filterText`,void 0),u([r()],X.prototype,`localEdits`,void 0),X=u([a(`mateu-matrix-grid`)],X);export{X as MateuMatrixGrid,G as cellName,B as columnGroupsOf,W as iconGlyph,R as initiallyCollapsed,z as initiallyCollapsedRows,L as matrixLinesOf,K as scrollerHeight,Y as stacksHeadings,H as toneOf};