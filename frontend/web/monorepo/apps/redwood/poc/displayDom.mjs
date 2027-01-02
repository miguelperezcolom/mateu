import { chromeText, moneyNumberText } from './i18n.mjs'
import { streamChat, buildChatBody, chatMarkdownToHtml, chatStatusText, chatTurnTextOf, chatUsageTextOf, dispatchChatEvent, latestUsage, mergeTurnUsage, uploadChatFiles } from './chat.mjs'
import { sanitizeHtml } from './richtext.mjs'
import { authHeadersOf, askForReauthentication } from './resilience.mjs'
import { hasConsentCookie, customComponentMountOf, rowActionIsRows } from './reduceContexts.mjs'
import { surfaceAtomOf } from './surfaces.mjs'

// The DOM side of the display atoms that VB bindings cannot paint by themselves: the BPMN diagram
// (an SVG drawn from its BPMN-DI), the cookie consent band (a cookie decides whether it shows),
// the right click of a ContextMenu, and the Chat component (a streamed conversation). Same idiom as
// installRichText/installMaps: the atom leaves a slot with data-* attributes, a MutationObserver
// fills each slot when it appears. The pure parts (bpmnDiagramOf, hasConsentCookie,
// chatTurnsOf…) are tested in Node; this file only touches the DOM.

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Observes the document and calls fill(el) for every element matching `selector` that appears
 *  (and when one of `attributes` changes on it). */
function observeSlots(doc, flag, selector, attributes, fill) {
  if (!doc || doc[flag] || typeof MutationObserver === 'undefined') return
  doc[flag] = true
  const scan = (root) => {
    if (!root || root.nodeType !== 1) return
    if (root.matches && root.matches(selector)) fill(root)
    for (const el of root.querySelectorAll(selector)) fill(el)
  }
  scan(doc.body || doc.documentElement)
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') { if (r.target.matches && r.target.matches(selector)) fill(r.target) } else for (const n of r.addedNodes) scan(n)
    }
  }).observe(doc.body || doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: attributes })
}

// ── BPMN ────────────────────────────────────────────────────────────────────────────────────
/** Draws the diagram spec (bpmnDiagramOf) as SVG: tasks as rounded boxes, events as circles (the
 *  end one thicker), gateways as diamonds, flows as arrowed polylines, names as text. */
export function drawBpmn(el, spec, doc = el.ownerDocument) {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', [spec.minX, spec.minY, spec.width, spec.height].join(' '))
  svg.setAttribute('width', '100%')
  svg.setAttribute('class', 'mateu-bpmn-svg')
  svg.setAttribute('aria-hidden', 'true')
  const el2 = (tag, attrs, parent = svg) => {
    const n = doc.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v))
    parent.appendChild(n)
    return n
  }
  const defs = el2('defs', {})
  const marker = el2('marker', { id: el.id + '-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto-start-reverse' }, defs)
  el2('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'mateu-bpmn-arrow' }, marker)
  for (const f of spec.flows || []) {
    el2('polyline', { points: f.points.map((p) => p.join(',')).join(' '), class: 'mateu-bpmn-flow', 'marker-end': 'url(#' + el.id + '-arrow)' })
  }
  for (const n of spec.nodes || []) {
    const cx = n.x + n.w / 2
    const cy = n.y + n.h / 2
    if (n.kind === 'event' || n.kind === 'end') {
      el2('circle', { cx, cy, r: Math.min(n.w, n.h) / 2, class: 'mateu-bpmn-event' + (n.kind === 'end' ? ' mateu-bpmn-end' : '') })
    } else if (n.kind === 'gateway') {
      el2('polygon', { points: [[cx, n.y], [n.x + n.w, cy], [cx, n.y + n.h], [n.x, cy]].map((p) => p.join(',')).join(' '), class: 'mateu-bpmn-gateway' })
    } else if (n.kind === 'note') {
      el2('path', { d: 'M ' + (n.x + 12) + ' ' + n.y + ' L ' + n.x + ' ' + n.y + ' L ' + n.x + ' ' + (n.y + n.h) + ' L ' + (n.x + 12) + ' ' + (n.y + n.h), class: 'mateu-bpmn-note' })
    } else {
      el2('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: n.kind === 'data' ? 2 : 10, class: 'mateu-bpmn-task' })
    }
    if (n.label) {
      const inside = n.kind === 'task' || n.kind === 'note'
      const t = el2('text', {
        x: cx, y: inside ? cy : n.y + n.h + 14,
        'text-anchor': 'middle', 'dominant-baseline': inside ? 'middle' : 'hanging', class: 'mateu-bpmn-label',
      })
      // a long name wraps on words over up to three lines inside its box
      const words = String(n.label).split(/\s+/)
      const lines = []
      let line = ''
      const max = inside ? Math.max(8, Math.floor(n.w / 7)) : 18
      for (const w of words) {
        if ((line + ' ' + w).trim().length > max && line) { lines.push(line); line = w } else line = (line + ' ' + w).trim()
      }
      if (line) lines.push(line)
      lines.slice(0, 3).forEach((l, i) => {
        const span = el2('tspan', { x: cx, dy: i === 0 ? (inside ? -(Math.min(lines.length, 3) - 1) * 7 : 0) : 14 }, t)
        span.textContent = l
      })
    }
  }
  // the flows' names last, at the middle of their middle segment: drawn first, at the end point,
  // the target's shape covered them («yes» out of the gateway was never seen)
  for (const f of spec.flows || []) {
    if (!f.label || !f.points || f.points.length < 2) continue
    const [mx, my, vertical] = bpmnFlowLabelPointOf(f.points)
    // beside a vertical segment (to its right), above a horizontal one
    const t = el2('text', vertical
      ? { x: mx + 6, y: my, 'text-anchor': 'start', 'dominant-baseline': 'middle', class: 'mateu-bpmn-flow-label' }
      : { x: mx, y: my - 6, 'text-anchor': 'middle', class: 'mateu-bpmn-flow-label' })
    t.textContent = f.label
  }
  // a box with its own height: the diagram scales into it
  if (el.style && el.style.height) { svg.setAttribute('height', '100%'); svg.style.maxHeight = 'none' }
  el.textContent = ''
  el.appendChild(svg)
}

/** Where a flow's name goes: the middle of its middle segment. */
export function bpmnFlowLabelPointOf(points) {
  const i = Math.max(0, Math.floor((points.length - 1) / 2))
  const a = points[i]
  const b = points[i + 1] || a
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) < Math.abs(b[1] - a[1])]
}

export function installBpmn(doc = typeof document !== 'undefined' ? document : null) {
  observeSlots(doc, '__mateuBpmn', '[data-mateu-bpmn]', ['data-mateu-bpmn'], (el) => {
    const raw = el.getAttribute('data-mateu-bpmn') || ''
    if (el.__mateuBpmn === raw) return
    el.__mateuBpmn = raw
    let spec
    try { spec = JSON.parse(raw) } catch (e) { return }
    if (!spec || !(spec.nodes || []).length) { el.textContent = chromeText('emptyProcess'); return }
    drawBpmn(el, spec, doc)
  })
}

// ── Cookie consent ─────────────────────────────────────────────────────────────────────────
export function installCookieConsent(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return
  observeSlots(doc, '__mateuCookie', '[data-mateu-cookie]', ['data-mateu-cookie'], (el) => {
    const name = el.getAttribute('data-mateu-cookie')
    el.hidden = !!name && hasConsentCookie(doc.cookie, name)
  })
  if (doc.__mateuCookieClicks) return
  doc.__mateuCookieClicks = true
  doc.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-mateu-cookie-dismiss]') : null
    const band = btn && btn.closest('[data-mateu-cookie]')
    if (!band) return
    const name = band.getAttribute('data-mateu-cookie')
    if (name) doc.cookie = encodeURIComponent(name) + '=dismiss; max-age=' + (365 * 24 * 3600) + '; path=/; SameSite=Lax'
    band.hidden = true
  }, true)
}

// ── ContextMenu: right click on the content before the menu opens that menu ───────────────────
export function installContextMenus(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuContextMenus) return
  doc.__mateuContextMenus = true
  doc.addEventListener('contextmenu', (e) => {
    // the menu atom follows its content in the same block: look up a few levels for one
    let node = e.target
    for (let depth = 0; node && depth < 5; depth++, node = node.parentElement) {
      const holder = node.querySelector && node.querySelector('.mateu-context-menu[data-mateu-context-menu="true"]')
      if (!holder) continue
      const menu = holder.querySelector('oj-menu')
      if (!menu || typeof menu.open !== 'function') return
      e.preventDefault()
      try { menu.open(e) } catch (err) { /* not upgraded yet */ }
      return
    }
  })
  // activateOnLeftClick: a plain click on what the menu wraps opens it too (not a click on a
  // control of its own, nor on the menu's button)
  doc.addEventListener('click', (e) => {
    const t = e.target
    if (!t || !t.closest || t.closest('a, button, oj-button, oj-menu-button, oj-menu, input, select, textarea, .mateu-context-menu')) return
    let node = t
    for (let depth = 0; node && depth < 5; depth++, node = node.parentElement) {
      const holder = node.querySelector && node.querySelector('.mateu-context-menu[data-mateu-context-left="true"]')
      if (!holder) continue
      const menu = holder.querySelector('oj-menu')
      if (!menu || typeof menu.open !== 'function') return
      try { menu.open(e) } catch (err) { /* not upgraded yet */ }
      return
    }
  })
}

// ── CustomComponent slots: the view the app registered paints itself into its slot ──────────────
export function installCustomComponents(doc = typeof document !== 'undefined' ? document : null) {
  observeSlots(doc, '__mateuCustomSlots', '[data-mateu-custom]', ['data-mateu-custom-props'], (el) => {
    const props = el.getAttribute('data-mateu-custom-props') || '{}'
    if (el.__mateuCustomProps === props) return
    el.__mateuCustomProps = props
    const mount = customComponentMountOf(el.getAttribute('data-mateu-custom'))
    if (!mount) return
    if (typeof el.__mateuCustomCleanup === 'function') { try { el.__mateuCustomCleanup() } catch (e) { /* its own */ } }
    el.textContent = ''
    let parsed = {}
    try { parsed = JSON.parse(props) } catch (e) { parsed = {} }
    try { el.__mateuCustomCleanup = mount(el, parsed) } catch (e) { el.textContent = chromeText('customFailed', { message: e && e.message }) }
  })
}

// ── The Chat component ─────────────────────────────────────────────────────────────────────
/** A conversation's turns → what the panel shows: each with its role class and its HTML (the
 *  assistant's answer as sanitised Markdown, the user's text escaped). Pure. */
export function chatTurnsOf(turns) {
  const escape = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return (turns || []).map((t) => ({
    role: t.role,
    cls: 'mateu-chat-turn mateu-chat-' + (t.role === 'user' ? 'user' : 'assistant'),
    html: t.role === 'user' ? '<p>' + escape(t.text) + '</p>' : sanitizeHtml(chatMarkdownToHtml(t.text || (t.error ? '' : '…'))),
  }))
}

const conversations = new Map()
// a chat session id names the conversation on the agent's side: unguessable, from the platform CSPRNG
const newSessionId = () => 'mateu-' + (globalThis.crypto && globalThis.crypto.randomUUID
  ? globalThis.crypto.randomUUID()
  : Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''))

/** Spectra's chat pieces (oj-sp-chat-message-block, oj-sp-chat-input), when the page can load them
 *  (VB with requirejs): the Chat component's turns and composer are then Spectra's; without them (a
 *  bare DOM, the Node tests) the hand-drawn ones. */
function withSpectraChat(cb) {
  const req = typeof window !== 'undefined' && typeof window.require === 'function' ? window.require : null
  if (!req) { cb(false); return }
  req(['oj-sp/chat-message-block/loader', 'oj-sp/chat-input/loader'], () => cb(true), () => cb(false))
}

export function installChatComponents(doc = typeof document !== 'undefined' ? document : null) {
  observeSlots(doc, '__mateuChatComponents', '[data-mateu-chat-url]', ['data-mateu-chat-url'], (el) => {
    if (el.__mateuChat) return
    el.__mateuChat = true
    withSpectraChat((sp) => { if (el.isConnected !== false) buildChatComponent(doc, el, sp) })
  })
}

function buildChatComponent(doc, el, sp) {
  {
    const key = el.id || el.getAttribute('data-mateu-chat-url')
    if (!conversations.has(key)) conversations.set(key, { sessionId: newSessionId(), turns: [], busy: false })
    const conv = conversations.get(key)
    el.textContent = ''
    const log = doc.createElement('div')
    log.className = 'mateu-chat-log'
    log.setAttribute('role', 'log')
    log.setAttribute('aria-live', 'polite')
    const form = doc.createElement('form')
    form.className = 'mateu-chat-form'
    // Spectra: its composer (textarea, Enter/send arrow, attach), outside VB's bindings
    if (sp) el.setAttribute('data-oj-binding-provider', 'none')
    const spInput = sp ? doc.createElement('oj-sp-chat-input') : null
    if (spInput) {
      spInput.suggestionData = []
      spInput.className = 'mateu-chat-sp-input mateu-chat-no-mic'
    }
    const input = doc.createElement('textarea')
    input.className = 'mateu-chat-input oj-typography-body-md'
    input.rows = 2
    input.setAttribute('aria-label', chromeText('chatInputLabel'))
    input.placeholder = chromeText('askSomething')
    const send = doc.createElement('oj-button')
    send.setAttribute('data-oj-binding-provider', 'none')
    send.setAttribute('chroming', 'callToAction')
    send.textContent = chromeText('chatSend')
    // what the agent is doing (its phase, the tool it calls, «Thinking… N s») and the tokens it used,
    // as in the shell panel: a polite status row and a quiet token line under the conversation
    const status = doc.createElement('div')
    status.className = 'mateu-chat-status oj-typography-body-sm oj-text-color-secondary'
    status.setAttribute('role', 'status')
    const tokens = doc.createElement('div')
    tokens.className = 'mateu-chat-tokens oj-typography-body-xs oj-text-color-secondary'
    // attachments, when the Chat declares an upload endpoint (Chat.uploadUrl): multipart "files"
    const uploadUrl = el.getAttribute('data-mateu-chat-upload') || ''
    let attachments = []
    const attached = doc.createElement('div')
    attached.className = 'mateu-chat-attached oj-typography-body-xs'
    if (uploadUrl) {
      const picker = doc.createElement('input')
      picker.setAttribute('type', 'file')
      picker.setAttribute('multiple', '')
      picker.setAttribute('hidden', '')
      const attach = doc.createElement('oj-button')
      attach.setAttribute('data-oj-binding-provider', 'none')
      attach.setAttribute('chroming', 'borderless')
      attach.setAttribute('class', 'mateu-chat-attach')
      attach.textContent = '📎'
      attach.setAttribute('aria-label', chromeText('chatAttach'))
      attach.setAttribute('title', chromeText('chatAttach'))
      attach.addEventListener('ojAction', (e) => { e.stopPropagation(); if (picker.click) picker.click() })
      picker.addEventListener('change', async () => {
        const files = Array.from(picker.files || [])
        if (!files.length) return
        try {
          const saved = await uploadChatFiles({ uploadUrl, files, sessionId: conv.sessionId, headers: authHeadersOf() })
          for (const f of saved) if (!attachments.some((a) => a.path === f.path)) attachments.push({ name: f.name || f.path, path: f.path })
        } catch (err) {
          conv.turns.push({ role: 'assistant', error: true, text: '⚠️ ' + (err && err.message ? err.message : String(err)) })
          paint()
        }
        picker.value = ''
        attached.textContent = attachments.length ? '📎 ' + attachments.map((a) => a.name).join(', ') : ''
      })
      form.appendChild(picker)
      if (spInput) {
        // Spectra's attach button opens OUR picker (any file; Spectra's own takes only images/PDF)
        spInput.addEventListener('click', (e) => {
          if (!e.target || !e.target.closest || !e.target.closest('.oj-sp-chat-input-attach-btn')) return
          e.preventDefault()
          e.stopImmediatePropagation()
          if (picker.click) picker.click()
        }, true)
      } else form.appendChild(attach)
    } else if (spInput) spInput.className += ' mateu-chat-no-attach'
    if (spInput) {
      form.classList.add('mateu-chat-sp-form')
      form.appendChild(spInput)
    } else {
      form.appendChild(input)
      form.appendChild(send)
    }
    el.appendChild(log)
    el.appendChild(status)
    el.appendChild(tokens)
    el.appendChild(attached)
    el.appendChild(form)
    const paint = () => {
      const turns = chatTurnsOf(conv.turns)
      if (sp) {
        // one Spectra block per turn, REUSED while the answer streams (only its messages change):
        // the person's text as text, the assistant's as the sanitised HTML chatTurnsOf rendered
        while (log.children.length > turns.length) log.removeChild(log.lastChild)
        turns.forEach((turn, i) => {
          let block = log.children[i]
          if (!block) {
            block = doc.createElement('oj-sp-chat-message-block')
            block.animateOptions = 'none'
            block.displayOptions = { botAvatar: false, userAvatar: false }
            // classList, never className: JET keeps a custom element hidden until it carries oj-complete
            block.classList.add(...turn.cls.split(' '), 'mateu-chat-block')
            block.sender = turn.role === 'user' ? 'user' : 'bot'
            log.appendChild(block)
          }
          const text = turn.role === 'user' ? String(conv.turns[i].text || '') : '<div class="mateu-chat-markdown">' + turn.html + '</div>'
          if (block.__mateuText !== text) { block.__mateuText = text; block.messages = [{ type: 'text', text }] }
        })
      } else {
        log.textContent = ''
        for (const turn of turns) {
          const div = doc.createElement('div')
          div.className = turn.cls
          div.innerHTML = turn.html
          log.appendChild(div)
        }
      }
      log.scrollTop = log.scrollHeight
      tokens.textContent = chatUsageTextOf(conv.usage)
    }
    const submit = async (given) => {
      const text = (typeof given === 'string' ? given : input.value).trim()
      if ((!text && !attachments.length) || conv.busy) return
      input.value = ''
      conv.busy = true
      if (spInput) spInput.disableAction = true
      const sentAttachments = attachments
      attachments = []
      attached.textContent = ''
      const names = sentAttachments.map((a) => a.name).join(', ')
      conv.turns.push({ role: 'user', text: names ? `${text}${text ? '\n\n' : ''}📎 ${names}` : text })
      const answer = { role: 'assistant', text: '' }
      conv.turns.push(answer)
      paint()
      const startedAt = Date.now()
      let progress = null
      let turnUsage = null
      let accumulated = ''
      let failure = null
      const showStatus = () => {
        status.textContent = chatStatusText({ busy: true, hasText: !!accumulated, elapsedSeconds: (Date.now() - startedAt) / 1000, progress, now: Date.now() })
      }
      showStatus()
      const ticking = setInterval(showStatus, 1000)
      // the agent's UI events, AS THEY ARRIVE and in order, through the shell's dispatcher (the same
      // the shell panel uses: navigation, render-screen, close, any other to the page's subscribers)
      let events = Promise.resolve()
      try {
        accumulated = await streamChat({
          url: el.getAttribute('data-mateu-chat-url'),
          body: buildChatBody({ message: text, sessionId: conv.sessionId, attachments: sentAttachments, currentRoute: location.pathname }),
          headers: () => authHeadersOf(),
          reauthenticate: askForReauthentication,
          onText: (all) => { accumulated = all; answer.text = all; paint(); showStatus() },
          onProgress: (p) => { progress = p; showStatus() },
          onUsage: (usage) => { turnUsage = mergeTurnUsage(turnUsage, usage) },
          onEvent: (ev) => { events = events.then(() => dispatchChatEvent(ev)).catch(() => undefined) },
        }) || accumulated
      } catch (err) {
        failure = err || new Error('Error')
      } finally {
        clearInterval(ticking)
        answer.text = chatTurnTextOf(accumulated, failure)
        answer.error = !!failure
        conv.usage = latestUsage(conv.usage, turnUsage)
        status.textContent = ''
        conv.busy = false
        if (spInput) spInput.disableAction = false
        paint()
      }
      await events
    }
    if (spInput) spInput.addEventListener('ojSpChatInputValueChanged', (e) => { void submit(String((e.detail && e.detail.value) || '')) })
    send.addEventListener('ojAction', (e) => { e.stopPropagation(); void submit() })
    form.addEventListener('submit', (e) => { e.preventDefault(); void submit() })
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() } })
    paint()
  }
}

// ── Fact actions in an oj-sp header: the icon button right after the fact's value ─────────────
// oj-sp's contextualInfo (the facts row of oj-sp-header-general-overview, also inside the general
// overview page) takes only {label, value}: it has no room for a fact's action (the pencil next to
// "EMPRESA"). The projection leaves the actions on the header element as JSON
// (`data-mateu-fact-actions`, factActionsJsonOf) and this puts a small icon button right after
// each value, which oj-sp draws as `<uid>_contextualInfo<index>`. oj-sp re-renders that row on
// its own, so it is re-checked on every change inside the header; a pass that finds everything in
// place touches nothing (no observer loop).
let factActionSink = null
/** Who runs a fact's action (the shell: the page's action channel, the one a Button's takes). */
export function setFactActionSink(fn) { factActionSink = typeof fn === 'function' ? fn : null }

const FACT_ACTIONS_HOST = '[data-mateu-fact-actions]'

/** The actions a header element carries ([] when none or unreadable). */
function factActionsOf(host) {
  const raw = host.getAttribute('data-mateu-fact-actions') || ''
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch (e) {
    return []
  }
}

/** Puts (or keeps, or removes) each fact action's button right after its value inside `host`. */
export function decorateFactActions(host, doc = host.ownerDocument) {
  const actions = factActionsOf(host)
  const keyOf = (a) => a.index + ':' + a.actionId
  const wanted = {}
  for (const a of actions) wanted[keyOf(a)] = a
  // a button whose fact no longer acts (another record, another projection) goes
  for (const old of Array.from(host.querySelectorAll('.mateu-fact-action'))) {
    if (!wanted[old.getAttribute('data-mateu-fact-key')]) old.remove()
  }
  if (!actions.length) return
  const ids = Array.from(host.querySelectorAll('[id]'))
  for (const a of actions) {
    const key = keyOf(a)
    const value = ids.find((el) => String(el.id).endsWith('_contextualInfo' + a.index))
    if (!value || !value.parentNode) continue // oj-sp shows the first 4 facts only
    const parent = value.parentNode
    const siblings = Array.from(parent.childNodes)
    const next = siblings[siblings.indexOf(value) + 1] || null
    if (next && next.nodeType === 1 && next.getAttribute('data-mateu-fact-key') === key) continue
    const stale = host.querySelector('.mateu-fact-action[data-mateu-fact-key="' + key + '"]')
    if (stale) stale.remove()
    const button = doc.createElement('button')
    button.setAttribute('type', 'button')
    button.setAttribute('class', 'mateu-fact-action')
    button.setAttribute('data-mateu-fact-key', key)
    button.setAttribute('data-action-id', a.actionId)
    if (a.parameters) button.setAttribute('data-mateu-fact-parameters', JSON.stringify(a.parameters))
    if (a.label) {
      button.setAttribute('aria-label', a.label)
      button.setAttribute('title', a.label)
    }
    const glyph = doc.createElement('span')
    glyph.setAttribute('class', a.iconClass || 'oj-ux-ico-edit')
    glyph.setAttribute('aria-hidden', 'true')
    button.appendChild(glyph)
    parent.insertBefore(button, next)
  }
}

// oj-sp-header-create-edit draws its own Cancel with a FIXED label (its translations and display
// options have none for it), so a crud's `cancelLabel()` («Discard») showed «Cancel». The header
// carries the wire's label (`data-mateu-cancel-label`) and this puts it on Spectra's button
// (`<header id>_cancelAction`); oj-sp re-renders it, so it is re-checked like the fact actions.
const CANCEL_LABEL_HOST = '[data-mateu-cancel-label]'
export function relabelCancel(host) {
  const label = host.getAttribute('data-mateu-cancel-label') || ''
  if (!label || !host.id) return
  const button = host.querySelector('[id="' + host.id + '_cancelAction"]')
  if (button && button.label !== label) button.label = label
}

/** Installs (once) the fact action buttons of every header that carries some, and their clicks
 *  — and the wire's Cancel label on a create/edit header (relabelCancel). */
export function installFactActions(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuFactActions) return
  doc.__mateuFactActions = true
  doc.addEventListener('click', (e) => {
    const button = e.target && e.target.closest ? e.target.closest('.mateu-fact-action') : null
    if (!button || !factActionSink) return
    let parameters = {}
    try { parameters = JSON.parse(button.getAttribute('data-mateu-fact-parameters') || '{}') || {} } catch (err) { parameters = {} }
    factActionSink(button.getAttribute('data-action-id'), parameters, surfaceAtomOf(button))
  })
  const root = doc.body || doc.documentElement
  for (const host of Array.from(root.querySelectorAll(FACT_ACTIONS_HOST))) decorateFactActions(host, doc)
  for (const host of Array.from(root.querySelectorAll(CANCEL_LABEL_HOST))) relabelCancel(host)
  if (typeof MutationObserver === 'undefined') return
  new MutationObserver((records) => {
    const hosts = new Set()
    for (const r of records) {
      const target = r.target && r.target.nodeType === 1 ? r.target : r.target && r.target.parentNode
      const host = target && target.closest ? target.closest(FACT_ACTIONS_HOST) : null
      if (host) hosts.add(host)
      for (const n of r.addedNodes || []) {
        if (n.nodeType !== 1) continue
        if (n.matches && n.matches(FACT_ACTIONS_HOST)) hosts.add(n)
        for (const h of Array.from(n.querySelectorAll ? n.querySelectorAll(FACT_ACTIONS_HOST) : [])) hosts.add(h)
      }
    }
    for (const host of hosts) decorateFactActions(host, doc)
    const relabel = new Set()
    for (const r of records) {
      const target = r.target && r.target.nodeType === 1 ? r.target : r.target && r.target.parentNode
      const host = target && target.closest ? target.closest(CANCEL_LABEL_HOST) : null
      if (host) relabel.add(host)
      for (const n of r.addedNodes || []) {
        if (n.nodeType !== 1) continue
        if (n.matches && n.matches(CANCEL_LABEL_HOST)) relabel.add(n)
        for (const h of Array.from(n.querySelectorAll ? n.querySelectorAll(CANCEL_LABEL_HOST) : [])) relabel.add(h)
      }
    }
    for (const host of relabel) relabelCancel(host)
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-mateu-fact-actions', 'data-mateu-cancel-label'] })
}

// ── AddOnPicker: the running total follows the switches at once (the web's header does) ─────────
/** Writes the picker's new total next to the switch that changed it (before the server answers). */
export function showAddOnTotal(target, total, currency) {
  const picker = target && target.closest ? target.closest('.mateu-addons') : null
  const out = picker ? picker.querySelector('.mateu-addons-total-value') : null
  if (out) out.textContent = (currency || '€') + ' ' + moneyNumberText(Number(total) || 0)
}

// ── Listings whose row click OPENS the record: the click is not a selection ─────────────────────
// oj-table selects the row a click lands on; on a listing whose rows open (the crud's view, a
// rowRoute, a master-detail) that click also ticked its checkbox — the web selects only from the
// checkbox. The last pointer press is remembered, and the selection chain undoes a change it caused.
let lastRowPress = { target: null, at: 0 }
/** Installs (once) the memory of the last pointer press. */
export function installRowClickSelectionGuard(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuRowPress) return
  doc.__mateuRowPress = true
  doc.addEventListener('pointerdown', (e) => { lastRowPress = { target: e.target, at: Date.now() } }, true)
}
/** Whether the selection change of `table` comes from a click on a row that OPENS (not from its
 *  checkbox, nor from the keyboard): that change is to be undone. ONE undo per press: the press is
 *  consumed, so the change the undo itself causes (the table fires selectedChanged again — at once,
 *  inside the same call, where the listener runs synchronously, as in the embedded <mateu-ui>) is
 *  not undone in turn: that ping-pong overflowed the stack in a VB 2701 host. */
export function selectionIsRowOpen(table, now = Date.now()) {
  const t = lastRowPress.target
  if (!table || !t || now - lastRowPress.at > 1500 || typeof table.contains !== 'function' || !table.contains(t)) return false
  const cls = String((table.getAttribute && table.getAttribute('class')) || '')
  if (!/(^|\s)mateu-rows-open(\s|$)/.test(cls)) return false
  const opens = !!(t.closest && t.closest('.oj-table-data-cell, td')) && rowActionIsRows(t, null)
  if (opens) lastRowPress = { target: null, at: 0 }
  return opens
}

// ── PaymentPicker: the pick is the client's (the web keeps it in the element's state) ───────────
/** Marks `id` as the picked method of a picker's methods row (its button takes the callToAction). */
export function pickPaymentMethod(methods, id) {
  if (!methods) return
  methods.setAttribute('data-selected', id)
  for (const b of Array.from(methods.querySelectorAll('[data-payment-method]'))) {
    const chroming = b.getAttribute('data-payment-method') === id ? 'callToAction' : 'outlined'
    try { b.chroming = chroming } catch (e) { /* not upgraded */ }
    b.setAttribute('chroming', chroming)
  }
}
/** The confirm's parameters: the picked method over the server's `selected`. */
export function paymentParametersOf(target, parameters) {
  const picker = target && target.closest ? target.closest('.mateu-payment') : null
  const methods = picker ? picker.querySelector('.mateu-payment-methods') : null
  const picked = methods ? methods.getAttribute('data-selected') : ''
  return picked ? { ...(parameters || {}), _method: picked } : { ...(parameters || {}) }
}
/** Installs (once) the method pick: a click marks it; a method WITHOUT methodActionId stays on the
 *  client (it used to send an empty action), one with it still tells the server. */
export function installPaymentPickers(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuPaymentPickers) return
  doc.__mateuPaymentPickers = true
  doc.addEventListener('click', (e) => {
    const button = e.target && e.target.closest ? e.target.closest('[data-payment-method]') : null
    if (!button) return
    pickPaymentMethod(button.closest('.mateu-payment-methods'), button.getAttribute('data-payment-method'))
    if (button.getAttribute('data-payment-local') === 'true') e.stopPropagation()
  }, true)
}

// ── Scoreboard (oj-sp-scoreboard): a card's drill-in ─────────────────────────────────────────
// The KPI band is Spectra's scoreboard (scoreboardAtomOf), drawn exactly as Spectra draws it: its
// items have no icon and none is added (MetricCard.icon is not shown on Redwood — owner's "pure
// KPI, like in Spectra"). Its only interaction is SELECTION — a filter that pre-selects the first
// card on mount —, so a MetricCard's actionId (drill-in) cannot ride it. The band is painted with
// selection off and this adds the drill-in, keyed by the item id ('k<i>' = the atom's metrics[i]),
// on the list's own item action (click or Enter on the card), sent through the page's action channel. The atom is read from the element's binding
// context (setScoreboardDataResolver: knockout's $current.data), so a band inside an inline island
// keeps the surface its metrics were tagged with.
let scoreboardSink = null
let scoreboardData = null
/** Who runs a card's drill-in (the shell: the page's action channel). */
export function setScoreboardActionSink(fn) { scoreboardSink = typeof fn === 'function' ? fn : null }
/** How to read the scoreboard atom from its element (the bridge: knockout's binding context). */
export function setScoreboardDataResolver(fn) { scoreboardData = typeof fn === 'function' ? fn : null }

const SCOREBOARD_HOST = 'oj-sp-scoreboard'
const KPI_ID = /_kpi_k(\d+)$/

/** The metric index of a scoreboard card container (its id ends in `_kpi_k<i>`), or -1. */
export function scoreboardIndexOf(el) {
  const m = el && el.id ? String(el.id).match(KPI_ID) : null
  return m ? Number(m[1]) : -1
}

/** Marks the cards that drill in (pointer + hover). Idempotent. */
export function decorateScoreboard(host, atom, doc = host.ownerDocument) {
  const metrics = (atom && atom.metrics) || []
  if (!metrics.length) return
  for (const card of Array.from(host.querySelectorAll('[id]'))) {
    const i = scoreboardIndexOf(card)
    const metric = i >= 0 ? metrics[i] : null
    if (!metric) continue
    const actionable = !!metric.actionId
    const cls = String(card.getAttribute('class') || '')
    const marked = /(^|\s)mateu-kpi-actionable(\s|$)/.test(cls)
    if (actionable && !marked) card.setAttribute('class', (cls + ' mateu-kpi-actionable').trim())
    if (!actionable && marked) card.setAttribute('class', cls.replace(/(^|\s)mateu-kpi-actionable(?=\s|$)/g, ' ').trim())
  }
}

/** What a card's item action runs: [actionId, parameters, {fromNested, surfaceId}] or null. */
export function scoreboardDrillInOf(atom, key) {
  const m = String(key == null ? '' : key).match(/^k(\d+)$/)
  const metric = m && atom && atom.metrics ? atom.metrics[Number(m[1])] : null
  if (!metric || !metric.actionId) return null
  return [metric.actionId, metric.parameters || {}, { fromNested: !!(atom.fromNested || metric.fromNested), surfaceId: metric.surfaceId || atom.surfaceId || '' }]
}

/** Installs (once) the scoreboards' drill-ins over the whole document. */
export function installScoreboards(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuScoreboards) return
  doc.__mateuScoreboards = true
  const atomOf = (host) => {
    try { return scoreboardData ? scoreboardData(host) : null } catch (e) { return null }
  }
  // capture: the list's item action does not have to bubble out of the scoreboard to be heard.
  // The card's TEXTS (its title, its metric) swallow the click before the list turns it into an
  // item action — only the card's padding drilled in —, so a click anywhere in an actionable card
  // runs it here, and the item action that may follow the same click is not run twice.
  let lastClick = { key: null, at: 0 }
  const runKey = (host, key) => {
    if (key === lastClick.key && Date.now() - lastClick.at < 800) return false
    const run = scoreboardDrillInOf(atomOf(host), key)
    // a band of an island's goes to THAT island (surfaces.mjs)
    if (run) { lastClick = { key, at: Date.now() }; scoreboardSink(run[0], run[1], surfaceAtomOf(host, run[2])) }
    return !!run
  }
  doc.addEventListener('click', (e) => {
    const host = e.target && e.target.closest ? e.target.closest(SCOREBOARD_HOST) : null
    if (!host || !scoreboardSink) return
    let card = e.target
    while (card && card !== host && scoreboardIndexOf(card) < 0) card = card.parentElement
    if (!card || card === host) return
    runKey(host, 'k' + scoreboardIndexOf(card))
  }, true)
  doc.addEventListener('ojItemAction', (e) => {
    const host = e.target && e.target.closest ? e.target.closest(SCOREBOARD_HOST) : null
    if (!host || !scoreboardSink) return
    const key = e.detail && e.detail.context ? e.detail.context.key : null
    runKey(host, key)
  }, true)
  if (typeof MutationObserver === 'undefined') return
  const root = doc.body || doc.documentElement
  const pass = (hosts) => { for (const host of hosts) decorateScoreboard(host, atomOf(host), doc) }
  pass(Array.from(root.querySelectorAll(SCOREBOARD_HOST)))
  new MutationObserver((records) => {
    const hosts = new Set()
    for (const r of records) {
      const target = r.target && r.target.nodeType === 1 ? r.target : r.target && r.target.parentNode
      const host = target && target.closest ? target.closest(SCOREBOARD_HOST) : null
      if (host) hosts.add(host)
      for (const n of r.addedNodes || []) {
        if (n.nodeType !== 1) continue
        if (n.matches && n.matches(SCOREBOARD_HOST)) hosts.add(n)
        for (const h of Array.from(n.querySelectorAll ? n.querySelectorAll(SCOREBOARD_HOST) : [])) hosts.add(h)
      }
    }
    pass(hosts)
  }).observe(root, { subtree: true, childList: true })
}

// ── Chart.actionId: a point of a chart drilled (oj-chart's ojItemDrill) runs the chart's action ──
let chartActionSink = null
export function setChartActionSink(fn) { chartActionSink = typeof fn === 'function' ? fn : null }

export function installChartActions(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuChartActions) return
  doc.__mateuChartActions = true
  doc.addEventListener('ojItemDrill', (e) => {
    const chart = e.target && e.target.closest && e.target.closest('[data-mateu-chart-action]')
    const detail = e.detail || {}
    const item = detail.itemData || detail.data || {}
    const point = item.point || (detail.data && detail.data.point)
    if (!chart || !point || !chartActionSink) return
    chartActionSink(chart.getAttribute('data-mateu-chart-action'), point, surfaceAtomOf(chart))
  })
}
