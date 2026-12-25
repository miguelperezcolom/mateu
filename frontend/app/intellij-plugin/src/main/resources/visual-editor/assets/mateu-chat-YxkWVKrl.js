<<<<<<<< HEAD:frontend/app/intellij-plugin/src/main/resources/visual-editor/assets/mateu-chat-YxkWVKrl.js
import{$ as e,$n as t,Ai as n,Br as r,Di as i,Ei as a,Hr as o,Kr as s,Ni as c,Q as l,Si as u,Ti as d,Ur as f,X as p,Y as m,Z as ee,_i as h,b as te,cr as g,ei as _,et as v,gr as y,ni as b,nt as x,si as S,tt as ne,vi as C}from"./index-C-Nnx7x_.js";import{a as w,o as T,r as E}from"./neutralChrome-CvV9Wa5P.js";function D(e){if(!e)return;let t=e.trim();if(t.startsWith(`/`)&&!t.startsWith(`//`))return t}function O(e,t){if(!e||(t.button??0)!==0||t.ctrlKey||t.metaKey||t.shiftKey||t.altKey)return;let n=e.getAttribute(`target`);if(!(n&&n!==`_self`))return D(e.getAttribute(`href`))}function re(e,t){let n=t.split(/[?#]/)[0],r,i=-1,a=e=>{for(let t of e??[]){if(t.separator)continue;if(t.submenus?.length){a(t.submenus);continue}if(t.remote)continue;let e=(t.route??``).split(/[?#]/)[0];e&&e!==`/`&&(n===e||n.startsWith(e.endsWith(`/`)?e:e+`/`))&&e.length>i&&(r=t,i=e.length)}};if(a(e),r)return{route:t,consumedRoute:r.consumedRoute??``,actionId:``,baseUrl:r.baseUrl??``,serverSideType:r.serverSideType,uriPrefix:r.uriPrefix}}function k(e,t,n=new Set){if(e&&typeof e==`object`&&!n.has(e)){n.add(e),Array.isArray(e)||t(e);for(let r of Array.isArray(e)?e:Object.values(e))r&&typeof r==`object`&&k(r,t,n)}}var ie=e=>e&&e.metadata&&typeof e.metadata.type==`string`?e.metadata.type:void 0;function ae(e,t){if(!e||typeof e!=`object`)return{fields:[],actions:[]};let n=[],r=new Map,i;k(e,e=>{let t=ie(e);t===`FormField`&&e.metadata.fieldId?n.push(e.metadata):t===`Page`&&!i?i=e.metadata:t===`Button`&&e.metadata.actionId&&(r.has(e.metadata.actionId)||r.set(e.metadata.actionId,e.metadata.label))});let a=t&&typeof t==`object`?t:e.initialData&&typeof e.initialData==`object`?e.initialData:{},o=new Set,s=[];for(let e of n){if(o.has(e.fieldId))continue;o.add(e.fieldId);let t={id:e.fieldId,label:e.label??e.fieldId,dataType:e.dataType??`string`,stereotype:e.stereotype??`regular`,required:!!e.required,readOnly:!!e.readOnly};a&&Object.prototype.hasOwnProperty.call(a,e.fieldId)&&(t.value=a[e.fieldId]),Array.isArray(e.options)&&e.options.length&&(t.options=e.options.map(e=>e&&typeof e==`object`?{value:e.value,label:e.label??String(e.value??``)}:{value:e,label:String(e)})),s.push(t)}let c=[],l=new Set;for(let t of Array.isArray(e.actions)?e.actions:[]){if(!t||!t.id||l.has(t.id))continue;l.add(t.id);let e={id:t.id,label:r.get(t.id)??t.id};t.shortcut&&(e.shortcut=t.shortcut),c.push(e)}for(let[e,t]of r)l.has(e)||(l.add(e),c.push({id:e,label:t??e}));let u={fields:s,actions:c},d=i&&(i.pageTitle||i.title)||void 0;return d&&(u.title=d),e.route&&(u.route=e.route),e.serverSideType&&(u.serverSideType=e.serverSideType),(e.pageType||i&&i.pageType)&&(u.pageType=e.pageType||i.pageType),u}function A(e){let t=[],n=e=>{let r=e.shadowRoot??e;(r.querySelectorAll?.(`mateu-component`))?.forEach(e=>{let r=e.component;r&&t.push(r),e.shadowRoot&&n(e)}),r.querySelectorAll?.(`*`).forEach(e=>{e.shadowRoot&&e.tagName!==`MATEU-COMPONENT`&&n(e)})};return n(e),t}function j(e=document,t){let n=null,r=-1;for(let i of A(e)){let e=ae(i,t),a=e.fields.length+e.actions.length+ +!!e.title;a>r&&(n=e,r=a)}return n}var M=`Ctrl+Shift+M`,oe=`Control+Shift+M`,se=e=>{if(!e||!e.ctrlKey||!e.shiftKey||e.altKey||e.metaKey||e.repeat)return!1;let t=typeof e.key==`string`?e.key:``;return/^[a-z]$/i.test(t)?t.toLowerCase()===`m`:e.code===`KeyM`},N=(e,t)=>`${x(e?`stopDictation`:`dictate`,t)} (${M})`,P={default:460,min:320,max:720},F=`mateu-chat-width`,I=e=>e==null||!Number.isFinite(e)?P.default:Math.round(Math.min(P.max,Math.max(P.min,e))),L=()=>{try{return typeof localStorage>`u`?void 0:localStorage}catch{return}},R=(e=L())=>{try{let t=e?.getItem(F);return t?I(Number(t)):P.default}catch{return P.default}},z=(e,t=L())=>{let n=I(e);try{t?.setItem(F,String(n))}catch{}return n},B=(e,t,n,r=!1)=>I(e+(r?t-n:n-t)),V=`mateu-chat-follow`,H=(e=L())=>{try{return e?.getItem(V)!==`off`}catch{return!0}},U=(e,t=L())=>{try{t?.setItem(V,e?`on`:`off`)}catch{}return e},W=e=>e===`navigation-requested`||e===`render-screen`;function G(e,t,n){if(e===`navigation-requested`){let e=t?.route;return typeof e==`string`&&e.trim()?C(`chatOpenDeferredRoute`,{route:e.trim()},n):h(`chatOpenDeferredScreen`,n)}return h(`chatShowDeferredScreen`,n)}var ce=(e,t,n)=>({name:e,detail:t,label:G(e,t,n)}),K=`mateu.chat.conversation`;function le(){try{return sessionStorage.getItem(`mateu.chat.conversation`)??void 0}catch{return}}function q(e){try{e?sessionStorage.setItem(K,e):sessionStorage.removeItem(K)}catch{}}function ue(e){let t=e?.id;return typeof t==`string`&&t.trim()?t:void 0}function de(e){if(!e||typeof e!=`object`)return;let t=e;return{fields:Array.isArray(t.fields)?t.fields.filter(e=>!!e&&typeof e.name==`string`):[],values:t.values&&typeof t.values==`object`&&!Array.isArray(t.values)?t.values:{}}}function fe(e){let t=e.fields.map(t=>({name:t.name,value:t.name in e.values?J(e.values[t.name]):`—`,set:t.name in e.values,user:t.scope===`user`,description:t.description}));for(let[n,r]of Object.entries(e.values))e.fields.some(e=>e.name===n)||t.push({name:n,value:J(r),set:!0,user:!1,description:void 0});return t}function J(e){return e==null?`—`:Array.isArray(e)?e.map(J).join(`, `):typeof e==`boolean`?e?`✓`:`✗`:typeof e==`object`?JSON.stringify(e):String(e)}function pe(e,t=Date.now(),n=`now`){if(!e)return``;let r=Date.parse(e);if(Number.isNaN(r))return``;let i=Math.max(0,Math.round((t-r)/6e4));if(i<1)return n;if(i<60)return`${i} min`;let a=Math.round(i/60);if(a<24)return`${a} h`;let o=Math.round(a/24);return o<7?`${o} d`:new Date(r).toLocaleDateString()}async function Y(e,t={}){let n=()=>fetch(e,{...t,headers:{Accept:`application/json`,..._(e),...t.headers??{}}}),r=await n();if(r.status===401&&(r=await u(Error(`401`),n).catch(()=>r)),!r.ok&&r.status!==404){let e=(await r.text().catch(()=>``)).replace(/\s+/g,` `).trim().slice(0,160);throw Error(`${r.status} ${e}`.trim())}return r}var X=(e,t)=>`${e.replace(/\/+$/,``)}/${encodeURIComponent(t)}`;async function me(e){let t=await Y(`${e}${e.includes(`?`)?`&`:`?`}archived=false`);return t.status===404?[]:((await t.json()).items??[]).filter(e=>e&&typeof e.id==`string`)}async function he(e,t){let n=await Y(X(e,t));if(n.status===404)return;let r=await n.json();return{conversation:r.conversation??{id:t},messages:(r.messages??[]).filter(e=>e&&typeof e.text==`string`),state:r.state&&typeof r.state==`object`?r.state:{}}}async function ge(e,t){await Y(X(e,t),{method:`DELETE`})}function _e(e){return e.filter(e=>e.role===`USER`||e.role===`ASSISTANT`).map(e=>({text:e.text,agent:e.role===`ASSISTANT`,created:e.created}))}var Z=e=>y.get()?.renderHeaderIconButton?.(e)??s`
========
import{$ as e,Ai as t,Ei as n,Kr as r,Li as i,Pi as a,Q as o,Si as s,Wr as c,X as l,Xr as u,Y as d,Z as ee,b as te,di as f,et as p,ii as m,ji as h,ki as g,nt as _,oi as v,qr as y,tr as b,tt as x,ur as S,vr as C,xi as w,yt as T}from"./index-B5Ia68xS.js";import{a as E,o as D,r as O}from"./neutralChrome-BZm-UG3k.js";function k(e){if(!e)return;let t=e.trim();if(t.startsWith(`/`)&&!t.startsWith(`//`))return t}function ne(e,t){if(!e||(t.button??0)!==0||t.ctrlKey||t.metaKey||t.shiftKey||t.altKey)return;let n=e.getAttribute(`target`);if(!(n&&n!==`_self`))return k(e.getAttribute(`href`))}function re(e,t){let n=t.split(/[?#]/)[0],r,i=-1,a=e=>{for(let t of e??[]){if(t.separator)continue;if(t.submenus?.length){a(t.submenus);continue}if(t.remote)continue;let e=(t.route??``).split(/[?#]/)[0];e&&e!==`/`&&(n===e||n.startsWith(e.endsWith(`/`)?e:e+`/`))&&e.length>i&&(r=t,i=e.length)}};if(a(e),r)return{route:t,consumedRoute:r.consumedRoute??``,actionId:``,baseUrl:r.baseUrl??``,serverSideType:r.serverSideType,uriPrefix:r.uriPrefix}}function A(e,t,n=new Set){if(e&&typeof e==`object`&&!n.has(e)){n.add(e),Array.isArray(e)||t(e);for(let r of Array.isArray(e)?e:Object.values(e))r&&typeof r==`object`&&A(r,t,n)}}var j=e=>e&&e.metadata&&typeof e.metadata.type==`string`?e.metadata.type:void 0;function M(e,t){if(!e||typeof e!=`object`)return{fields:[],actions:[]};let n=[],r=new Map,i;A(e,e=>{let t=j(e);t===`FormField`&&e.metadata.fieldId?n.push(e.metadata):t===`Page`&&!i?i=e.metadata:t===`Button`&&e.metadata.actionId&&(r.has(e.metadata.actionId)||r.set(e.metadata.actionId,e.metadata.label))});let a=t&&typeof t==`object`?t:e.initialData&&typeof e.initialData==`object`?e.initialData:{},o=new Set,s=[];for(let e of n){if(o.has(e.fieldId))continue;o.add(e.fieldId);let t={id:e.fieldId,label:e.label??e.fieldId,dataType:e.dataType??`string`,stereotype:e.stereotype??`regular`,required:!!e.required,readOnly:!!e.readOnly};a&&Object.prototype.hasOwnProperty.call(a,e.fieldId)&&(t.value=a[e.fieldId]),Array.isArray(e.options)&&e.options.length&&(t.options=e.options.map(e=>e&&typeof e==`object`?{value:e.value,label:e.label??String(e.value??``)}:{value:e,label:String(e)})),s.push(t)}let c=[],l=new Set;for(let t of Array.isArray(e.actions)?e.actions:[]){if(!t||!t.id||l.has(t.id))continue;l.add(t.id);let e={id:t.id,label:r.get(t.id)??t.id};t.shortcut&&(e.shortcut=t.shortcut),c.push(e)}for(let[e,t]of r)l.has(e)||(l.add(e),c.push({id:e,label:t??e}));let u={fields:s,actions:c},d=i&&(i.pageTitle||i.title)||void 0;return d&&(u.title=d),e.route&&(u.route=e.route),e.serverSideType&&(u.serverSideType=e.serverSideType),(e.pageType||i&&i.pageType)&&(u.pageType=e.pageType||i.pageType),u}function ie(e){let t=[],n=e=>{let r=e.shadowRoot??e;(r.querySelectorAll?.(`mateu-component`))?.forEach(e=>{let r=e.component;r&&t.push(r),e.shadowRoot&&n(e)}),r.querySelectorAll?.(`*`).forEach(e=>{e.shadowRoot&&e.tagName!==`MATEU-COMPONENT`&&n(e)})};return n(e),t}function ae(e=document,t){let n=null,r=-1;for(let i of ie(e)){let e=M(i,t),a=e.fields.length+e.actions.length+ +!!e.title;a>r&&(n=e,r=a)}return n}var oe=`Ctrl+Shift+M`,se=`Control+Shift+M`,ce=e=>{if(!e||!e.ctrlKey||!e.shiftKey||e.altKey||e.metaKey||e.repeat)return!1;let t=typeof e.key==`string`?e.key:``;return/^[a-z]$/i.test(t)?t.toLowerCase()===`m`:e.code===`KeyM`},N=(e,t)=>`${_(e?`stopDictation`:`dictate`,t)} (${oe})`,P={default:460,min:320,max:720},F=`mateu-chat-width`,I=e=>e==null||!Number.isFinite(e)?P.default:Math.round(Math.min(P.max,Math.max(P.min,e))),L=()=>{try{return typeof localStorage>`u`?void 0:localStorage}catch{return}},R=(e=L())=>{try{let t=e?.getItem(F);return t?I(Number(t)):P.default}catch{return P.default}},z=(e,t=L())=>{let n=I(e);try{t?.setItem(F,String(n))}catch{}return n},B=(e,t,n,r=!1)=>I(e+(r?t-n:n-t)),V=`mateu-chat-follow`,H=(e=L())=>{try{return e?.getItem(V)!==`off`}catch{return!0}},U=(e,t=L())=>{try{t?.setItem(V,e?`on`:`off`)}catch{}return e},W=e=>e===`navigation-requested`||e===`render-screen`;function le(e,t,n){if(e===`navigation-requested`){let e=t?.route;return typeof e==`string`&&e.trim()?s(`chatOpenDeferredRoute`,{route:e.trim()},n):w(`chatOpenDeferredScreen`,n)}return w(`chatShowDeferredScreen`,n)}var ue=(e,t,n)=>({name:e,detail:t,label:le(e,t,n)}),G=`mateu.chat.conversation`;function de(){try{return sessionStorage.getItem(`mateu.chat.conversation`)??void 0}catch{return}}function K(e){try{e?sessionStorage.setItem(G,e):sessionStorage.removeItem(G)}catch{}}function fe(e){let t=e?.id;return typeof t==`string`&&t.trim()?t:void 0}function pe(e){if(!e||typeof e!=`object`)return;let t=e;return{fields:Array.isArray(t.fields)?t.fields.filter(e=>!!e&&typeof e.name==`string`):[],values:t.values&&typeof t.values==`object`&&!Array.isArray(t.values)?t.values:{}}}function me(e){let t=e.fields.map(t=>({name:t.name,value:t.name in e.values?q(e.values[t.name]):`—`,set:t.name in e.values,user:t.scope===`user`,description:t.description}));for(let[n,r]of Object.entries(e.values))e.fields.some(e=>e.name===n)||t.push({name:n,value:q(r),set:!0,user:!1,description:void 0});return t}function q(e){return e==null?`—`:Array.isArray(e)?e.map(q).join(`, `):typeof e==`boolean`?e?`✓`:`✗`:typeof e==`object`?JSON.stringify(e):String(e)}function he(e,t=Date.now(),n=`now`){if(!e)return``;let r=Date.parse(e);if(Number.isNaN(r))return``;let i=Math.max(0,Math.round((t-r)/6e4));if(i<1)return n;if(i<60)return`${i} min`;let a=Math.round(i/60);if(a<24)return`${a} h`;let o=Math.round(a/24);return o<7?`${o} d`:new Date(r).toLocaleDateString(T())}async function J(e,t={}){let r=()=>fetch(e,{...t,headers:{Accept:`application/json`,...m(e),...t.headers??{}}}),i=await r();if(i.status===401&&(i=await n(Error(`401`),r).catch(()=>i)),!i.ok&&i.status!==404){let e=(await i.text().catch(()=>``)).replace(/\s+/g,` `).trim().slice(0,160);throw Error(`${i.status} ${e}`.trim())}return i}var Y=(e,t)=>`${e.replace(/\/+$/,``)}/${encodeURIComponent(t)}`;async function ge(e){let t=await J(`${e}${e.includes(`?`)?`&`:`?`}archived=false`);return t.status===404?[]:((await t.json()).items??[]).filter(e=>e&&typeof e.id==`string`)}async function X(e,t){let n=await J(Y(e,t));if(n.status===404)return;let r=await n.json();return{conversation:r.conversation??{id:t},messages:(r.messages??[]).filter(e=>e&&typeof e.text==`string`),state:r.state&&typeof r.state==`object`?r.state:{}}}async function _e(e,t){await J(Y(e,t),{method:`DELETE`})}function ve(e){return e.filter(e=>e.role===`USER`||e.role===`ASSISTANT`).map(e=>({text:e.text,agent:e.role===`ASSISTANT`,created:e.created}))}var Z=e=>C.get()?.renderHeaderIconButton?.(e)??u`
>>>>>>>> 9c30e3ab47:frontend/app/intellij-plugin/src/main/resources/visual-editor/assets/mateu-chat-aba6ZMWs.js
        <button class="chat-header-btn ${e.cssClasses??``}" @click="${e.onClick}"
                title="${e.title??e.label}" aria-label="${e.label}"
                aria-pressed="${e.pressed===void 0?y:String(e.pressed)}">
            ${S(e.icon,`width: var(--lumo-icon-size-m, 1.5rem); height: var(--lumo-icon-size-m, 1.5rem);`)}
        </button>`,Q=[`#e91e63`,`#1676f3`,`#10b981`,`#8b5cf6`,`#f59e0b`,`#ef4444`],ye=e=>Q[Math.abs(e??0)%Q.length],be=e=>(e??`?`).split(/\s+/).filter(e=>e).map(e=>e[0]).slice(0,2).join(``).toUpperCase()||`?`,$=class extends r{constructor(...t){super(...t),this.freshConversation=!1,this.stateOpen=!0,this.showingHistory=!1,this.restored=!1,this.menu=[],this.fallbackSessionId=f(),this.menuContextSent=!1,this.conversationKey=f(43),this.attachments=[],this.uploading=!1,this.expanded=!1,this.toggleExpanded=()=>{this.expanded=!this.expanded},this.follow=H(),this.toggleFollow=()=>{this.follow=U(!this.follow)},this.followLabel=void 0,this.followingLabel=void 0,this.label=void 0,this.closable=!0,this.width=R(),this.resizing=!1,this.dragStart=void 0,this.isRtl=()=>getComputedStyle(this).direction===`rtl`,this.onResizeStart=e=>{e.button===0&&(e.preventDefault(),this.dragStart={x:e.clientX,width:this.width},this.resizing=!0,e.currentTarget.setPointerCapture?.(e.pointerId))},this.onResizeMove=e=>{this.dragStart&&(this.width=B(this.dragStart.width,this.dragStart.x,e.clientX,this.isRtl()))},this.onResizeEnd=e=>{this.dragStart&&(this.dragStart=void 0,this.resizing=!1,e.currentTarget.releasePointerCapture?.(e.pointerId),this.width=z(this.width))},this.onResizeKey=e=>{let t=this.isRtl()?`ArrowLeft`:`ArrowRight`,n=this.isRtl()?`ArrowRight`:`ArrowLeft`,r;e.key===t?r=this.width+24:e.key===n?r=this.width-24:e.key===`Home`?r=P.min:e.key===`End`&&(r=P.max),r!==void 0&&(e.preventDefault(),this.width=z(I(r)))},this.onResizeReset=()=>{this.width=z(P.default)},this.items=[],this.listening=!1,this.recognitionAvailable=!1,this.loading=!1,this.elapsedSeconds=0,this.progressTick=0,this.startListening=()=>{this.recognition&&(this.listening?(this.recognition.stop(),this.listening=!1):(this.recognition.start(),this.listening=!0))},this.onShortcutKeydown=e=>{ce(e)&&this.panelOpen&&this.recognitionAvailable&&(e.preventDefault(),this.startListening())},this.onSpeechResult=e=>{if(this.recognition){let t=e,n=t.results[t.results[0].length-1][0].transcript;this.messageInputElement&&(this.messageInputElement.value=n,this.send(new CustomEvent(`submit`,{detail:{value:n},bubbles:!0,composed:!0})))}},this.pickFiles=()=>this.fileInputElement?.click(),this.onFilesPicked=async e=>{let t=e.target,n=Array.from(t.files??[]);if(t.value=``,n.length&&this.uploadUrl){this.uploading=!0;try{let e=new FormData;e.append(`sessionId`,this.chatSessionId);for(let t of n)e.append(`files`,t,t.name);let t={};Object.assign(t,m(this.uploadUrl));let r=await fetch(this.uploadUrl,{method:`POST`,headers:t,body:e});if(!r.ok)throw Error(`Upload failed: ${r.status}`);let i=((await r.json()).files??[]).filter(e=>e&&e.path);this.attachments=[...this.attachments,...i]}catch(e){this.addMessage(`⚠️ No se pudieron subir los ficheros: ${e instanceof Error?e.message:e}`,`agent`)}finally{this.uploading=!1}}},this.removeAttachment=e=>{this.attachments=this.attachments.filter(t=>t.path!==e)},this.send=async t=>{this.messageInputElement?.setAttribute(`disabled`,`disabled`);let r=t.detail.value.trim(),i=this.sseUrl,a=this.attachments;if(!r&&a.length===0||!i)return;let c=a.length?`${r}${r?`

`:``}📎 ${a.map(e=>e.name).join(`, `)}`:r;this.addMessage(c,`user`),this.attachments=[];let u=this.addMessage(``,`agent`);this.startLoading();let d=``;try{let t=()=>{let e={Accept:`text/event-stream`,"Content-Type":`application/json`};return Object.assign(e,m(i??``)),e},c=this.contextProvider?.(),f=ae(document,c?.componentState),p=!!f&&(f.fields.length>0||f.actions.length>0||!!f.title),h=this.enclosingApp(),g=this.menu.length?this.menu:h?.menu??[],_=this.mcpUrl??h?.mcpUrl;this.conversationBound??=te(this.conversationKey);let v=await this.conversationBound;v||(this.conversationBound=void 0);let y=JSON.stringify({message:r,sessionId:this.chatSessionId,currentRoute:window.location.pathname,...a.length&&{attachments:a},...c!=null&&{context:c},...p&&{screen:f},..._&&{mcpUrl:new URL(_,window.location.origin).href},...v&&{agentKey:this.conversationKey},...this.conversationId&&{conversationId:this.conversationId},...!this.conversationId&&this.freshConversation&&{newConversation:!0},...!this.menuContextSent&&{menuContext:this.buildMenuContext(g)}});this.menuContextSent=!0;let b=()=>fetch(i,{method:`POST`,headers:t(),body:y}),S=await b();if(S.status===401&&(S=await n(Error(`401`),b).catch(()=>S)),!S.ok){let e=await S.text();throw Error(s(`chatServerError`,{status:S.status,error:e}))}let C=S.body?.getReader();if(!C)throw Error(`No se pudo obtener el reader del stream.`);let T=new TextDecoder,E=new o,D=new l,O=new ee(Date.now());this.progress=O;let k=t=>{let n=e(t);switch(n.kind){case`usage`:x(n.usage)||(this.tokenUsage={...this.tokenUsage,...n.usage});return;case`delta`:d=D.delta(n.text),O.text(Date.now());break;case`text`:d=D.line(n.text),O.text(Date.now());break;case`error`:d=D.error(n.message);break;case`status`:O.status(n.detail,Date.now());break;case`tool`:O.tool(n.detail,Date.now());break;case`event`:n.event===`conversation`?this.onConversation(n.detail):n.event===`state`?this.chatState=pe(n.detail)??this.chatState:this.onAgentEvent(n.event,n.detail);return}this.progressTick++,(n.kind===`delta`||n.kind===`text`||n.kind===`error`)&&this.updateMessage(u,d)};for(;;){let{done:e,value:t}=await C.read();if(e){E.push(T.decode()),E.end().forEach(k);break}E.push(T.decode(t,{stream:!0})).forEach(k)}d||this.updateMessage(u,w(`chatNoAnswer`))}catch(e){console.error(`Error en el flujo SSE:`,e);let t=e?.message??String(e);(t===`Failed to fetch`||t===`network error`||t===`Load failed`)&&!d?this.updateMessage(u,w(`chatConnectionClosed`)):this.updateMessage(u,w(`chatErrorPrefix`)+t)}finally{this.stopLoading(),setTimeout(()=>{this.messageInputElement&&(this.messageInputElement.value=``)},250),this.messageInputElement?.removeAttribute(`disabled`),this.messageInputElement?.focus()}},this.newConversation=()=>{this.loading||(this.items=[],this.conversationId=void 0,this.freshConversation=!0,this.chatState=void 0,this.tokenUsage=void 0,this.showingHistory=!1,K(void 0),this.messageInputElement?.focus())},this.toggleHistory=async()=>{if(this.showingHistory=!this.showingHistory,this.showingHistory&&this.conversationsUrl){this.historyError=void 0;try{this.history=await ge(this.conversationsUrl)}catch(e){this.history=[],this.historyError=s(`chatHistoryFailed`,{error:e instanceof Error?e.message:String(e)})}}},this.removeConversation=async(e,t)=>{if(e.stopPropagation(),this.conversationsUrl)try{await _e(this.conversationsUrl,t),this.history=(this.history??[]).filter(e=>e.id!==t),t===this.conversationId&&this.newConversation(),this.showingHistory=!0}catch(e){this.historyError=s(`chatHistoryFailed`,{error:e instanceof Error?e.message:String(e)})}},this.onMessageClick=e=>{let t=ne(e.composedPath().find(e=>e instanceof HTMLAnchorElement)??null,e);if(!t)return;e.preventDefault();let n=re(this.menu,t);n?this.dispatchEvent(new CustomEvent(`navigation-requested`,{detail:n,bubbles:!0,composed:!0})):b(this,t)},this.closeChat=()=>{this.dispatchEvent(new CustomEvent(`close-requested`,{bubbles:!0,composed:!0}))},this.submitFromInput=()=>{let e=this.messageInputElement?.value?.trim()??``;e&&this.send(new CustomEvent(`submit`,{detail:{value:e},bubbles:!0,composed:!0}))},this.onInputKeydown=e=>{e.key===`Enter`&&(e.preventDefault(),this.submitFromInput())}}get chatSessionId(){return v()??this.fallbackSessionId}updated(e){if(super.updated(e),e.has(`conversationsUrl`)&&this.conversationsUrl&&!this.restored){this.restored=!0;let e=de();e&&this.items.length===0&&this.open(e,!1)}e.has(`width`)&&this.style.setProperty(`--mateu-chat-width`,`${this.width}px`),this.style.getPropertyValue(`--mateu-chat-wide`)||this.style.setProperty(`--mateu-chat-wide`,`60vw`)}get panelOpen(){return this.isConnected&&this.slot!==`detail-hidden`}connectedCallback(){super.connectedCallback(),window.addEventListener(`keydown`,this.onShortcutKeydown,!0);let e=window.SpeechRecognition||window.webkitSpeechRecognition;if(e){let t=new e;this.recognition=t,t.lang=`es-ES`,t.onend=()=>{setTimeout(()=>{if(this.listening&&this.recognition)try{this.recognition.start()}catch{}},250)},this.recognitionAvailable=!0,t.onresult=this.onSpeechResult,t.onerror=e=>{console.error(`Error de reconocimiento: `+e.error),this.listening&&this.recognition&&setTimeout(()=>{this.recognition.start()},250)}}}disconnectedCallback(){window.removeEventListener(`keydown`,this.onShortcutKeydown,!0),super.disconnectedCallback()}scrollBottom(){setTimeout(()=>{this.scrollContainer&&this.scrollContainer.scrollTo({top:this.scrollContainer.scrollHeight,behavior:`smooth`})},0)}addMessage(e,t){let n={text:e,time:new Date().toLocaleTimeString(T()),userName:t.includes(`agent`)?_(`title`):w(`chatYou`),userColorIndex:t.includes(`agent`)?2:1};return this.items=[...this.items,n],this.scrollBottom(),this.items.length-1}updateMessage(e,t){this.items=this.items.map((n,r)=>r===e?{...n,text:t}:n),this.scrollBottom()}buildMenuContext(e,t=[]){let n=[];for(let r of e){if(r.separator||r.remote)continue;let e=[...t,r.label];if(r.submenus&&r.submenus.length>0)n.push(...this.buildMenuContext(r.submenus,e));else{let t={path:e,navigation:{route:r.route,consumedRoute:r.consumedRoute,actionId:r.actionId??``,baseUrl:r.baseUrl,serverSideType:r.serverSideType,uriPrefix:r.uriPrefix}};r.description&&(t.description=r.description),r.listing&&(t.listing=r.listing),n.push(t)}}return n}startLoading(){this.loading=!0,this.elapsedSeconds=0,this._elapsedTimer=setInterval(()=>{this.elapsedSeconds++},1e3)}stopLoading(){this.loading=!1,this.progress=void 0,clearInterval(this._elapsedTimer),this._elapsedTimer=void 0}onConversation(e){let t=fe(e);t&&(this.conversationId=t,this.freshConversation=!1,this.conversationsUrl&&K(t),this.history&&=void 0)}async open(e,t=!0){if(this.conversationsUrl&&!this.loading)try{let n=await X(this.conversationsUrl,e);if(!n){K(void 0),t&&(this.historyError=w(`chatConversationGone`));return}this.items=ve(n.messages).map(e=>({text:e.text,time:e.created?new Date(e.created).toLocaleTimeString(T()):void 0,userName:e.agent?_(`title`):w(`chatYou`),userColorIndex:e.agent?2:1})),this.conversationId=n.conversation.id,this.freshConversation=!1,K(n.conversation.id),this.chatState=Object.keys(n.state).length?{fields:[],values:n.state}:void 0,this.tokenUsage=void 0,this.showingHistory=!1,this.scrollBottom()}catch(e){t&&(this.historyError=s(`chatHistoryFailed`,{error:e instanceof Error?e.message:String(e)}))}}renderHistory(){let e=this.history;return u`
            <div class="chat-history" role="region" aria-label="${w(`chatHistory`)}">
                ${this.historyError?u`<p class="chat-history-error" role="alert">${this.historyError}</p>`:y}
                ${e===void 0?u`<p class="chat-history-empty">…</p>`:e.length===0&&!this.historyError?u`<p class="chat-history-empty">${w(`chatHistoryEmpty`)}</p>`:u`<ul class="chat-history-list">
                        ${e.map(e=>u`
                            <li class="chat-history-item ${e.id===this.conversationId?`current`:``}">
                                <button type="button" class="chat-history-open" @click="${()=>this.open(e.id)}"
                                        aria-current="${e.id===this.conversationId?`true`:y}">
                                    <span class="chat-history-title">${e.title||`…`}</span>
                                    <span class="chat-history-meta">${[e.agentName,he(e.updated,Date.now(),w(`chatJustNow`))].filter(e=>e).join(` · `)}</span>
                                </button>
                                <button type="button" class="chat-history-delete" title="${w(`chatDeleteConversation`)}"
                                        aria-label="${w(`chatDeleteConversation`)}"
                                        @click="${t=>this.removeConversation(t,e.id)}">${S(`vaadin:trash`,`width: 1em; height: 1em;`)}</button>
                            </li>`)}
                    </ul>`}
            </div>`}renderState(){let e=this.chatState;if(!e||e.fields.length===0&&Object.keys(e.values).length===0)return y;let t=me(e);return u`
            <details class="chat-state" ?open="${this.stateOpen}"
                     @toggle="${e=>{this.stateOpen=e.target.open}}">
                <summary>${w(`chatState`)}</summary>
                <dl>
                    ${t.map(e=>u`
                        <div class="chat-state-row ${e.set?``:`unset`}" title="${e.description??y}">
                            <dt>${e.name}${e.user?u` <span class="chat-state-user" title="${w(`chatStateRemembered`)}">★</span>`:y}</dt>
                            <dd>${e.value}</dd>
                        </div>`)}
                </dl>
            </details>`}onAgentEvent(e,t){(e!==`close-requested`||this.closable)&&(!this.follow&&W(e)?this.deferOnLastAnswer(ue(e,t)):this.applyAgentEventNow(e,t))}deferOnLastAnswer(e){let t=this.items.length-1;for(;t>=0&&this.items[t].userColorIndex!==2;)t--;t<0&&(t=this.addMessage(``,`agent`)),this.items=this.items.map((n,r)=>r===t?{...n,deferred:[...n.deferred??[],e]}:n),this.scrollBottom()}applyAgentEventNow(e,t){d(this,e,t,{onRenderFailed:e=>this.addMessage(s(`chatGeneratedScreenFailed`,{error:e instanceof Error?e.message:String(e)}),`agent`)})}enclosingApp(){for(let e=this;e;e=e.parentNode instanceof ShadowRoot?e.parentNode.host:e.parentNode)if(e instanceof HTMLElement&&e.tagName.toLowerCase()===`mateu-app`){let t=e.component?.metadata;return t?{menu:t.menu,mcpUrl:t.mcpUrl}:void 0}}progressLine(){return this.progress?.line(Date.now())??`Thinking… ${this.elapsedSeconds}s`}renderToolSteps(){let e=this.progress?.steps??[];return e.length?u`
            <ul class="tool-steps" aria-label="${w(`toolsUsed`)}">
                ${e.map(e=>u`
                    <li class="tool-step ${e.running?`running`:e.error?`failed`:`done`}"
                        title="${e.server?`${e.name} (${e.server})`:e.name}">
                        <span class="tool-step-icon">${e.running?`…`:e.error?`✕`:`✓`}</span>
                        <span class="tool-step-name">${e.name}</span>
                        ${e.running?y:u`<span class="tool-step-time">${p(e.ms)}</span>`}
                        ${e.error?u`<span class="tool-step-error">${e.error}</span>`:y}
                    </li>
                `)}
            </ul>
        `:y}render(){return u`
            <div class="chat-container">
                <div class="chat-header">
                    ${S(`vaadin:comments-o`,``,`chat-title-icon`)}
                    <h2 class="chat-title">${this.label?.trim()||_(`title`)}</h2>
                    <div class="chat-header-actions">
                        ${this.conversationsUrl?u`
                            ${Z({icon:`vaadin:plus`,label:w(`chatNewConversation`),cssClasses:`chat-new`,onClick:()=>this.newConversation()})}
                            ${Z({icon:`vaadin:clock`,label:w(`chatHistory`),cssClasses:`chat-history-toggle`,pressed:this.showingHistory,onClick:()=>{this.toggleHistory()}})}`:y}
                        <button type="button" class="nbtn chat-follow ${this.follow?`following`:``}"
                                aria-pressed="${this.follow?`true`:`false`}"
                                title="${_(this.follow?`followOn`:`followOff`)}"
                                @click="${this.toggleFollow}">
                            ${E}
                            <span>${this.follow?this.followingLabel?.trim()||_(`following`):this.followLabel?.trim()||_(`follow`)}</span>
                        </button>
                        ${Z({icon:this.expanded?`vaadin:compress`:`vaadin:expand-full`,label:_(this.expanded?`restore`:`expand`),cssClasses:`chat-expand`,onClick:()=>this.toggleExpanded()})}
                        ${this.closable?Z({icon:`lumo:cross`,label:_(`close`),cssClasses:`chat-close`,onClick:()=>this.closeChat()}):y}
                    </div>
                </div>
                ${this.showingHistory?this.renderHistory():y}
                <div class="scroll-container" ?hidden="${this.showingHistory}">
                    ${this.items.length===0&&!this.loading?u`
                        <div class="chat-empty">
                            ${S(`vaadin:comments-o`,``,`chat-empty-icon`)}
                            <p>${_(`empty`)}</p>
                        </div>`:y}
                    <div class="message-list" role="list" @click="${this.onMessageClick}">
                        ${this.items.map((e,t)=>u`
                            <div class="message" role="listitem">
                                <div class="avatar" style="background: ${ye(e.userColorIndex)};">${be(e.userName)}</div>
                                <div class="message-body">
                                    <div class="message-meta">
                                        <span class="message-name">${e.userName}</span>
                                        <span class="message-time">${e.time}</span>
                                    </div>
                                    <mateu-markdown class="message-text" no-remote-images .content="${e.text??``}"></mateu-markdown>
                                    ${e.deferred?.length?u`
                                        <div class="chat-deferred">
                                            ${e.deferred.map(e=>u`
                                                <button type="button" class="chat-deferred-action"
                                                        @click="${()=>this.applyAgentEventNow(e.name,e.detail)}">
                                                    ${S(e.name===`render-screen`?`vaadin:viewport`:`vaadin:arrow-right`,`width: 1em; height: 1em;`)}
                                                    <span>${e.label}</span>
                                                </button>`)}
                                        </div>`:y}
                                    ${t===this.items.length-1&&this.loading?this.renderToolSteps():y}
                                </div>
                            </div>
                        `)}
                    </div>
                </div>
                ${this.tokenUsage?u`
                    <div class="token-bar">
                        <span class="token-label">Tokens:</span>
                        ${this.tokenUsage.inputTokens==null?y:u`<span class="token-chip">in&nbsp;<strong>${this.tokenUsage.inputTokens}</strong></span>`}
                        ${this.tokenUsage.outputTokens==null?y:u`<span class="token-chip">out&nbsp;<strong>${this.tokenUsage.outputTokens}</strong></span>`}
                        ${this.tokenUsage.totalTokens==null?y:u`<span class="token-chip">total&nbsp;<strong>${this.tokenUsage.totalTokens}</strong></span>`}
                    </div>
                `:y}
                ${this.loading?u`
                    <div class="loading-bar">
                        <span class="spinner"></span>
                        <span class="loading-text">${this.progressLine()}</span>
                    </div>
                `:y}
                ${this.renderState()}
                ${this.attachments.length?u`
                    <div class="attachments">
                        ${this.attachments.map(e=>u`
                            <span class="attachment-chip" title="${e.path}">
                                ${S(`vaadin:paperclip`)} ${e.name}
                                <button class="attachment-remove" @click="${()=>this.removeAttachment(e.path)}" aria-label="${s(`removeNamed`,{name:e.name})}">${S(`vaadin:close-small`)}</button>
                            </span>`)}
                    </div>
                `:y}
                <div class="input-bar">
                    ${this.uploadUrl?u`
                        <button class="mic-btn" title="${w(`attachFiles`)}"
                                @click="${this.pickFiles}" ?disabled="${this.uploading}"
                                aria-label="${w(`attachFiles`)}">${this.uploading?`…`:S(`vaadin:paperclip`)}</button>
                        <input class="file-input" type="file" multiple hidden
                               @change="${this.onFilesPicked}"/>
                    `:y}
                    <button class="mic-btn"
                            title="${N(this.listening)}"
                            aria-label="${N(this.listening)}"
                            aria-keyshortcuts="${se}"
                            aria-pressed="${this.listening?`true`:`false`}"
                            style="color: ${this.listening?`red`:`var(--lumo-contrast-50pct, #767676)`};"
                            @click="${this.startListening}"
                            ?disabled="${!this.recognitionAvailable}"
                    >${O}</button>
                    <input class="msg-input"
                           placeholder="${_(`placeholder`)}"
                           aria-label="${_(`placeholder`)}"
                           @keydown="${this.onInputKeydown}"/>
                    <button class="nbtn primary" ?disabled="${this.loading}" @click="${this.submitFromInput}">${_(`send`)}</button>
                </div>
                <div class="resize-handle ${this.resizing?`resizing`:``}" role="separator"
                     aria-orientation="vertical" tabindex="0" aria-label="${_(`resize`)}"
                     aria-valuemin="${P.min}" aria-valuemax="${P.max}" aria-valuenow="${this.width}"
                     @pointerdown="${this.onResizeStart}" @pointermove="${this.onResizeMove}"
                     @pointerup="${this.onResizeEnd}" @pointercancel="${this.onResizeEnd}"
                     @keydown="${this.onResizeKey}" @dblclick="${this.onResizeReset}"></div>
            </div>
        `}static{this.styles=[D,a`
        :host {
            display: block;
            height: 100%;
            /* border-box, because the app shell sets padding on this host inline (appRenderer adds
               padding-top so the panel clears the header). Under the default content-box that
               padding is ADDED to the 100%, so the panel ends up taller than the slot that holds
               it and the overflow falls off the bottom of the viewport — which is where the input
               bar lives, so the mic, the field and Send were all clipped when opened. */
            box-sizing: border-box;
        }

        /* Wide mode (⤢): the shell gives the panel ~60% of the viewport (mateu-app's styles,
           --mateu-chat-wide); the conversation keeps a readable measure inside it. */
        :host([expanded]) .message-list,
        :host([expanded]) .input-bar,
        :host([expanded]) .attachments,
        :host([expanded]) .token-bar,
        :host([expanded]) .loading-bar {
            max-width: 820px;
            margin-left: auto;
            margin-right: auto;
            width: 100%;
            box-sizing: border-box;
        }

        .chat-container {
            position: relative;
            height: 100%;
            display: flex;
            flex-direction: column;
            box-sizing: border-box;
            background: var(--lumo-base-color, #fff);
        }

        .scroll-container[hidden] { display: none; }
        .chat-history {
            flex: 1;
            overflow-y: auto;
            padding: var(--lumo-space-s, 8px) var(--lumo-space-m, 12px);
        }
        .chat-history-empty, .chat-history-error {
            color: var(--lumo-secondary-text-color, #5a6573);
            font-size: var(--lumo-font-size-s, .875rem);
        }
        .chat-history-error { color: var(--lumo-error-text-color, #c62828); }
        .chat-history-list { list-style: none; margin: 0; padding: 0; }
        .chat-history-item {
            display: flex;
            align-items: center;
            border-radius: var(--lumo-border-radius-m, 6px);
        }
        .chat-history-item:hover, .chat-history-item.current { background: var(--lumo-contrast-5pct, rgba(0, 0, 0, .05)); }
        .chat-history-open {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 2px;
            border: none;
            background: transparent;
            cursor: pointer;
            font: inherit;
            text-align: start;
            padding: var(--lumo-space-s, 8px);
            color: var(--lumo-body-text-color, #1a1a1a);
        }
        .chat-history-title {
            max-width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-weight: 500;
        }
        .chat-history-meta {
            font-size: var(--lumo-font-size-xs, .8125rem);
            color: var(--lumo-secondary-text-color, #5a6573);
        }
        .chat-history-delete {
            border: none;
            background: transparent;
            cursor: pointer;
            padding: var(--lumo-space-s, 8px);
            color: var(--lumo-contrast-50pct, #767676);
            border-radius: var(--lumo-border-radius-m, 6px);
        }
        .chat-history-delete:hover { color: var(--lumo-error-text-color, #c62828); }
        .chat-state {
            margin: var(--lumo-space-xs, 6px) var(--lumo-space-m, 12px) 0;
            padding: var(--lumo-space-xs, 6px) var(--lumo-space-s, 10px);
            border: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, .1));
            border-radius: var(--lumo-border-radius-m, 6px);
            font-size: var(--lumo-font-size-s, .875rem);
            max-height: 30%;
            overflow-y: auto;
        }
        .chat-state summary {
            cursor: pointer;
            font-weight: 600;
            color: var(--lumo-secondary-text-color, #5a6573);
        }
        .chat-state dl { margin: var(--lumo-space-xs, 6px) 0 0; display: grid; gap: 2px; }
        .chat-state-row { display: flex; gap: var(--lumo-space-s, 8px); }
        .chat-state-row dt { min-width: 7em; color: var(--lumo-secondary-text-color, #5a6573); }
        .chat-state-row dd { margin: 0; overflow-wrap: anywhere; }
        .chat-state-row.unset dd { color: var(--lumo-contrast-50pct, #767676); }
        .chat-state-user { color: var(--lumo-primary-text-color, #1676f3); }

        .attachments {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            padding: 6px 12px 0;
        }
        .attachment-chip {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font: 500 12px ui-sans-serif, system-ui, sans-serif;
            background: var(--lumo-contrast-10pct, #eef1f4);
            color: var(--lumo-body-text-color, #222);
            border-radius: 999px;
            padding: 3px 6px 3px 10px;
            max-width: 220px;
        }
        .attachment-chip > :not(.attachment-remove) {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .attachment-remove {
            border: none;
            background: transparent;
            cursor: pointer;
            color: var(--lumo-contrast-60pct, #767676);
            font-size: 11px;
            line-height: 1;
            padding: 2px 4px;
            border-radius: 50%;
        }
        .attachment-remove:hover { background: var(--lumo-contrast-20pct, #dcdcdc); }


        /* The panel's header: its icon and title (a panel title, not a caption), then the
           expand/close buttons grouped at the end — tertiary icon buttons like the app header's. */
        .chat-header {
            display: flex;
            align-items: center;
            gap: var(--lumo-space-s, .5rem);
            min-height: var(--lumo-size-l, 2.75rem);
            padding: 0.25rem 0.5rem 0.25rem 1rem;
            border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, .1));
            flex-shrink: 0;
        }
        .chat-title-icon {
            flex-shrink: 0;
            width: var(--lumo-icon-size-m, 1.5rem);
            height: var(--lumo-icon-size-m, 1.5rem);
            color: var(--lumo-primary-text-color, #1676f3);
        }
        .chat-title {
            margin: 0;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-size: var(--lumo-font-size-l, 1.125rem);
            font-weight: 600;
            line-height: var(--lumo-line-height-xs, 1.25);
            color: var(--lumo-header-text-color, #1a1a1a);
        }
        .chat-header-actions {
            display: flex;
            align-items: center;
            gap: var(--lumo-space-xs, .25rem);
            margin-inline-start: auto;
            flex-shrink: 0;
        }
        .chat-header-actions > * {
            margin: 0;
            color: var(--mateu-header-icon-color, var(--lumo-secondary-text-color, #5a6573));
        }
        .chat-header-btn {
            border: none;
            background: transparent;
            cursor: pointer;
            font: inherit;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: var(--lumo-size-m, 2.25rem);
            min-height: var(--lumo-size-m, 2.25rem);
            border-radius: var(--lumo-border-radius-m, 6px);
        }
        .chat-header-btn:hover {
            background: var(--lumo-contrast-5pct, rgba(0, 0, 0, .05));
            color: var(--lumo-body-text-color, #1a1a1a);
        }
        .chat-header-btn[aria-pressed="true"] {
            color: var(--lumo-primary-text-color, #1676f3);
        }
        /* Follow mode: a "Follow" pill with a robot — outlined when off, filled with the primary
           colour when on. Lumo tokens with neutral fallbacks, like the rest of the
           panel's chrome (neutralChrome.ts). */
        .chat-header-actions > .chat-follow {
            margin-inline-end: var(--lumo-space-xs, .25rem);
        }
        .chat-header-actions > .nbtn.chat-follow {
            height: var(--lumo-size-s, 1.875rem);
            padding: 0 var(--lumo-space-m, .875rem) 0 var(--lumo-space-s, .625rem);
            border: 1px solid var(--lumo-contrast-50pct, rgba(25, 39, 52, .5));
            border-radius: 999px;
            background: transparent;
            color: var(--lumo-body-text-color, #1a1a1a);
            font-weight: 500;
        }
        .chat-header-actions > .nbtn.chat-follow:hover {
            background: var(--lumo-contrast-5pct, rgba(0, 0, 0, .05));
        }
        .chat-header-actions > .nbtn.chat-follow.following {
            border-color: var(--lumo-primary-color, #1676f3);
            background: var(--lumo-primary-color, #1676f3);
            color: var(--lumo-primary-contrast-color, #fff);
        }
        .chat-header-actions > .nbtn.chat-follow.following:hover {
            filter: brightness(1.08);
        }
        .chat-header-actions > .nbtn.chat-follow:focus-visible {
            outline: 2px solid var(--lumo-primary-color-50pct, rgba(22, 118, 243, .5));
            outline-offset: 2px;
        }
        .chat-header-actions > .nbtn.chat-follow svg {
            width: 1.1em;
            height: 1.1em;
        }
        .chat-header-btn:focus-visible {
            outline: 2px solid var(--lumo-primary-color-50pct, rgba(22, 118, 243, .5));
            outline-offset: 1px;
        }

        /* Before the first message: what the panel is for. */
        .chat-empty {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: var(--lumo-space-s, .5rem);
            padding: var(--lumo-space-xl, 2.5rem) var(--lumo-space-l, 1.5rem) 0;
            text-align: center;
            color: var(--lumo-secondary-text-color, #5a6573);
            font-size: var(--lumo-font-size-s, .875rem);
        }
        .chat-empty p { margin: 0; max-width: 22rem; }
        .chat-empty-icon {
            width: var(--lumo-icon-size-l, 2.25rem);
            height: var(--lumo-icon-size-l, 2.25rem);
            color: var(--lumo-contrast-30pct, rgba(0, 0, 0, .3));
        }

        /* The edge on the panel's end side: drag it (or ←/→ on it) to resize between 320 and
           720px; a double click resets. Not in wide mode, nor on a phone, where the panel's width
           is the shell's. */
        .resize-handle {
            position: absolute;
            inset-block: 0;
            inset-inline-end: -4px;
            width: 8px;
            cursor: col-resize;
            touch-action: none;
            z-index: 2;
        }
        .resize-handle::after {
            content: '';
            position: absolute;
            inset-block: 0;
            inset-inline-start: 3px;
            width: 2px;
            background: transparent;
            transition: background-color .15s;
        }
        .resize-handle:hover::after, .resize-handle.resizing::after, .resize-handle:focus-visible::after {
            background: var(--lumo-primary-color-50pct, rgba(22, 118, 243, .5));
        }
        .resize-handle:focus-visible { outline: none; }
        :host([expanded]) .resize-handle { display: none; }
        @media (max-width: 600px) {
            /* a phone: the panel already covers the content — no edge, no wide mode */
            .resize-handle, .chat-expand { display: none; }
        }

        .scroll-container {
            flex: 1;
            overflow-y: auto;
            min-height: 0;
        }

        .message-list {
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
            padding: 0.75rem 1rem;
            font-size: 12px;
        }

        .message {
            display: flex;
            gap: 0.5rem;
            align-items: flex-start;
        }

        .avatar {
            width: 1.75rem;
            height: 1.75rem;
            border-radius: 50%;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #fff;
            font-size: 0.65rem;
            font-weight: 600;
            user-select: none;
        }

        .message-body {
            flex: 1;
            min-width: 0;
        }

        .message-meta {
            display: flex;
            align-items: baseline;
            gap: 0.5rem;
        }

        .message-name {
            font-weight: 600;
            color: var(--lumo-body-text-color, #1a1a1a);
        }

        .message-time {
            font-size: 0.7rem;
            color: var(--lumo-secondary-text-color, #5f6b7a);
        }

        .message-text {
            color: var(--lumo-body-text-color, #1a1a1a);
            overflow-wrap: anywhere;
        }

        .message-text img,
        .message-text svg {
            max-width: 100%;
            height: auto;
            display: block;
            border-radius: 8px;
        }

        .message-text > :first-child {
            margin-top: 0.15rem;
        }

        .message-text > :last-child {
            margin-bottom: 0;
        }

        /* Follow mode off: what the agent asked to show, waiting for the user's click. */
        .chat-deferred {
            display: flex;
            flex-wrap: wrap;
            gap: 0.4rem;
            margin-top: 0.5rem;
        }
        .chat-deferred-action {
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
            padding: 0.25rem 0.7rem;
            border: 1px solid var(--lumo-primary-color-50pct, rgba(22, 118, 243, .5));
            border-radius: 999px;
            background: var(--lumo-primary-color-10pct, rgba(22, 118, 243, .1));
            color: var(--lumo-primary-text-color, #1676f3);
            font: inherit;
            font-size: var(--lumo-font-size-xs, .8125rem);
            cursor: pointer;
            max-width: 100%;
            overflow-wrap: anywhere;
        }
        .chat-deferred-action:hover {
            background: var(--lumo-primary-color-50pct, rgba(22, 118, 243, .2));
        }
        .chat-deferred-action:focus-visible {
            outline: 2px solid var(--lumo-primary-color-50pct, rgba(22, 118, 243, .5));
            outline-offset: 1px;
        }

        .input-bar {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.75rem 1rem;
            border-top: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, .1));
            flex-shrink: 0;
        }

        .mic-btn {
            background: none;
            border: none;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 0.35rem;
            border-radius: var(--lumo-border-radius-s, 4px);
            line-height: 1;
        }

        .mic-btn svg {
            width: 1.1rem;
            height: 1.1rem;
        }

        .mic-btn:hover:not(:disabled) {
            background: var(--lumo-contrast-10pct, rgba(0, 0, 0, .1));
        }

        .mic-btn:disabled {
            cursor: default;
            opacity: .4;
        }

        .msg-input {
            flex: 1;
            min-width: 0;
            box-sizing: border-box;
            height: var(--lumo-size-m, 2.25rem);
            padding: 0 0.75rem;
            border: 1px solid var(--lumo-contrast-20pct, rgba(0, 0, 0, .2));
            border-radius: var(--lumo-border-radius-m, 4px);
            background: var(--lumo-base-color, #fff);
            color: var(--lumo-body-text-color, #1a1a1a);
            font-family: inherit;
            font-size: var(--lumo-font-size-s, .875rem);
            outline: none;
        }

        .msg-input:focus {
            border-color: var(--lumo-primary-color, #1676f3);
        }

        .msg-input:disabled {
            opacity: .5;
        }

        .token-bar {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.25rem 1rem;
            background: var(--lumo-contrast-5pct, rgba(0, 0, 0, .04));
            border-top: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, .1));
            font-size: var(--lumo-font-size-xs, .75rem);
            color: var(--lumo-secondary-text-color, #555);
            flex-wrap: wrap;
        }

        .token-label {
            font-weight: 600;
            color: var(--lumo-secondary-text-color, #5f6b7a);
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }

        .token-chip {
            background: var(--lumo-contrast-10pct, rgba(0, 0, 0, .1));
            border-radius: var(--lumo-border-radius-s, 4px);
            padding: 0.1rem 0.4rem;
            font-variant-numeric: tabular-nums;
        }

        .loading-bar {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.4rem 1rem;
            background: var(--lumo-contrast-5pct, rgba(0, 0, 0, .04));
            border-top: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, .1));
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-secondary-text-color, #555);
        }

        .loading-text {
            font-variant-numeric: tabular-nums;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            min-width: 0;
        }

        /* The tool calls of the turn in course, under the agent's message. */
        .tool-steps {
            list-style: none;
            margin: 0.25rem 0 0;
            padding: 0;
            display: flex;
            flex-direction: column;
            gap: 2px;
            font-size: var(--lumo-font-size-xs, .75rem);
            color: var(--lumo-secondary-text-color, #555);
        }
        .tool-step {
            display: flex;
            align-items: baseline;
            gap: 0.4rem;
            min-width: 0;
        }
        .tool-step-icon {
            width: 1em;
            text-align: center;
            flex-shrink: 0;
        }
        .tool-step.done .tool-step-icon { color: var(--lumo-success-text-color, #0a7d3c); }
        .tool-step.failed .tool-step-icon,
        .tool-step-error { color: var(--lumo-error-text-color, #c62828); }
        .tool-step-name {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .tool-step-time { font-variant-numeric: tabular-nums; flex-shrink: 0; }
        .tool-step-error {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            min-width: 0;
        }

        .spinner {
            display: inline-block;
            width: 14px;
            height: 14px;
            border: 2px solid var(--lumo-contrast-20pct, rgba(0, 0, 0, .2));
            border-top-color: var(--lumo-primary-color, #1676f3);
            border-radius: 50%;
            animation: spin 0.7s linear infinite;
            flex-shrink: 0;
        }

        @keyframes spin {
            to { transform: rotate(360deg); }
        }
    `]}};c([h({attribute:!1})],$.prototype,`contextProvider`,void 0),c([h({attribute:!1})],$.prototype,`mcpUrl`,void 0),c([h()],$.prototype,`sseUrl`,void 0),c([h()],$.prototype,`uploadUrl`,void 0),c([h()],$.prototype,`conversationsUrl`,void 0),c([t()],$.prototype,`conversationId`,void 0),c([t()],$.prototype,`chatState`,void 0),c([t()],$.prototype,`stateOpen`,void 0),c([t()],$.prototype,`showingHistory`,void 0),c([t()],$.prototype,`history`,void 0),c([t()],$.prototype,`historyError`,void 0),c([h({attribute:!1})],$.prototype,`menu`,void 0),c([t()],$.prototype,`attachments`,void 0),c([t()],$.prototype,`uploading`,void 0),c([g(`.file-input`)],$.prototype,`fileInputElement`,void 0),c([h({type:Boolean,reflect:!0})],$.prototype,`expanded`,void 0),c([t()],$.prototype,`follow`,void 0),c([h()],$.prototype,`followLabel`,void 0),c([h()],$.prototype,`followingLabel`,void 0),c([h()],$.prototype,`label`,void 0),c([h({type:Boolean})],$.prototype,`closable`,void 0),c([t()],$.prototype,`width`,void 0),c([t()],$.prototype,`resizing`,void 0),c([h()],$.prototype,`items`,void 0),c([g(`.scroll-container`)],$.prototype,`scrollContainer`,void 0),c([g(`.msg-input`)],$.prototype,`messageInputElement`,void 0),c([t()],$.prototype,`recognition`,void 0),c([t()],$.prototype,`listening`,void 0),c([t()],$.prototype,`recognitionAvailable`,void 0),c([t()],$.prototype,`loading`,void 0),c([t()],$.prototype,`elapsedSeconds`,void 0),c([t()],$.prototype,`tokenUsage`,void 0),c([t()],$.prototype,`progress`,void 0),c([t()],$.prototype,`progressTick`,void 0),$=c([i(`mateu-chat`)],$);export{$ as MateuChat,Z as chatHeaderButton};