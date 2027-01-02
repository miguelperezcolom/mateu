// The conversation (a MessageList with something only a conversation draws, or with an input):
//  · its messages are cell boxes of the atoms template (core/content.mjs), so each one holds the
//    page's own components and buttons;
//  · the box to write in, and the following of the last message, are mounted here, over the slots the
//    template leaves. What is being written (text, files) is kept here, by box: an answer that
//    redraws the page does not take it away.
// The rules (Enter, when a person has gone up) are the web's own: libs/mateu conversationModel.ts.
import { chromeText } from './i18n.mjs'
import { mateuBundleResolver } from './vendor/bundleResolver.mjs'
import { resolveUploadTarget, currentUploadAssetBase } from './fileUploads.mjs'
import { authHeadersOf } from './resilience.mjs'
import { storedTokenMayGoTo } from './hostHeaders.mjs'
import { surfaceAtomOf } from './surfaces.mjs'
import { runQuietly } from './busy.mjs'

let messageBoxSink = null
export function setMessageBoxActionSink(fn) { messageBoxSink = typeof fn === 'function' ? fn : null }

/** One file to `/upload` as multipart/form-data: the id the server answers, or undefined. */
export async function uploadMultipart(file, fetchImpl = (u, i) => fetch(u, i)) {
  const body = new FormData()
  body.append('file', file, file.name)
  const url = resolveUploadTarget(currentUploadAssetBase(), '/upload')
  try {
    const answer = await fetchImpl(url, { method: 'POST', body, headers: storedTokenMayGoTo(url) ? authHeadersOf() : {} })
    return answer.ok ? await answer.text() : undefined
  } catch (e) {
    return undefined
  }
}

/** What each box holds, by box. */
const messageBoxStates = new Map()
export const messageBoxStateOf = (id) => {
  if (!messageBoxStates.has(id)) messageBoxStates.set(id, { text: '', files: [], written: undefined, focused: false })
  return messageBoxStates.get(id)
}

const BOX_ICONS = {
  attach: 'M12 5v14M5 12h14',
  send: 'M12 19V5M6 11l6-6 6 6',
  stop: 'M7 7h10v10H7z',
}
function boxIconButton(doc, cls, label, icon) {
  const b = doc.createElement('button')
  b.setAttribute('type', 'button')
  b.className = cls
  b.setAttribute('aria-label', label)
  b.setAttribute('title', label)
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', BOX_ICONS[icon])
  svg.appendChild(path)
  b.appendChild(svg)
  return b
}

/** Builds (or redraws, when its spec changed) the box in its slot. */
export function fillMessageBox(doc, el) {
  const raw = el.getAttribute('data-mateu-message-box') || ''
  if (!raw || el.__mateuBox === raw) return
  el.__mateuBox = raw
  let spec
  try { spec = JSON.parse(raw) } catch (e) { return }
  const state = messageBoxStateOf(spec.boxId)
  // what the page puts in the box replaces what was written, once for each new text it says
  let put = false
  if (spec.text !== state.written) {
    state.written = spec.text
    if (spec.text) { state.text = spec.text; put = true }
  }
  const slotButton = el.__mateuLatest
  el.textContent = ''
  const box = doc.createElement('div')
  box.className = 'mateu-box'
  const chips = doc.createElement('ul')
  chips.className = 'mateu-box-files'
  const line = doc.createElement('div')
  line.className = 'mateu-box-line'
  const status = doc.createElement('div')
  status.className = 'mateu-box-status'
  status.setAttribute('role', 'alert')
  const area = doc.createElement('textarea')
  const name = spec.placeholder || chromeText('message')
  area.setAttribute('rows', '1')
  area.setAttribute('aria-label', name)
  area.setAttribute('placeholder', name)
  area.value = state.text
  const stopping = !!(spec.busy && spec.stopActionId)
  const go = stopping
    ? boxIconButton(doc, 'mateu-box-go mateu-box-stop', chromeText('boxStop'), 'stop')
    : boxIconButton(doc, 'mateu-box-go', chromeText('messageSend'), 'send')
  const sendable = () => !spec.busy && !state.files.some((f) => f.id === undefined) && (state.text.trim() !== '' || state.files.length > 0)
  const refresh = () => { if (!stopping) go.disabled = !sendable() }
  const grow = () => {
    if (!area.style) return
    area.style.height = 'auto'
    if (area.scrollHeight) area.style.height = area.scrollHeight + 'px'
  }
  const run = (actionId, parameters) => {
    // an answer is read, and stopped, while it is written: no veil over the page
    runQuietly(actionId)
    if (messageBoxSink) messageBoxSink(actionId, parameters, surfaceAtomOf(el))
  }
  const paintFiles = () => {
    chips.textContent = ''
    for (const file of state.files) {
      const li = doc.createElement('li')
      if (file.id === undefined) li.setAttribute('data-waiting', '')
      const label = doc.createElement('span')
      label.textContent = file.name
      li.appendChild(label)
      const x = doc.createElement('button')
      x.setAttribute('type', 'button')
      x.setAttribute('aria-label', chromeText('remove') + ' ' + file.name)
      x.textContent = '✕'
      x.addEventListener('click', () => { state.files = state.files.filter((f) => f !== file); paintFiles(); refresh() })
      li.appendChild(x)
      chips.appendChild(li)
    }
  }
  const send = () => {
    if (!spec.actionId || !sendable()) return
    const parameters = { message: state.text, ...(spec.attachments ? { files: state.files.map(({ id, name }) => ({ id, name })) } : {}) }
    state.text = ''
    state.files = []
    area.value = ''
    paintFiles(); grow(); refresh()
    followToEnd(doc, spec.conversationId)
    run(spec.actionId, parameters)
  }
  const attach = async (files) => {
    for (const file of Array.from(files || [])) {
      const entry = { name: file.name }
      state.files = [...state.files, entry]
      paintFiles(); refresh()
      const id = await uploadMultipart(file)
      state.files = state.files.flatMap((f) => (f !== entry ? [f] : id === undefined ? [] : [{ ...entry, id }]))
      if (id === undefined) status.textContent = file.name + ': ' + chromeText('uploadFailed')
      // the box may have been rebuilt while it was uploading
      if (el.__mateuRepaintFiles) el.__mateuRepaintFiles()
    }
  }
  el.__mateuRepaintFiles = () => { paintFiles(); refresh() }
  area.addEventListener('input', () => { state.text = area.value; grow(); refresh() })
  area.addEventListener('focus', () => { state.focused = true })
  area.addEventListener('blur', () => { if (area.isConnected !== false) state.focused = false })
  area.addEventListener('keydown', (e) => {
    if (!mateuBundleResolver.sendsOnKey(e)) return
    e.preventDefault()
    send()
  })
  go.addEventListener('click', () => (stopping ? run(spec.stopActionId, {}) : send()))
  if (spec.attachments) {
    const picker = doc.createElement('input')
    picker.setAttribute('type', 'file')
    picker.setAttribute('multiple', '')
    picker.setAttribute('hidden', '')
    const add = boxIconButton(doc, 'mateu-box-attach', chromeText('attachFiles'), 'attach')
    add.addEventListener('click', () => picker.click && picker.click())
    picker.addEventListener('change', () => { void attach(Array.from(picker.files || [])); picker.value = '' })
    area.addEventListener('paste', (e) => {
      const files = Array.from((e.clipboardData && e.clipboardData.files) || [])
      if (!files.length) return
      e.preventDefault()
      void attach(files)
    })
    const drag = (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return
      e.preventDefault()
      if (e.type === 'dragover') box.setAttribute('data-dropping', '')
      else box.removeAttribute('data-dropping')
      if (e.type === 'drop') void attach(Array.from(e.dataTransfer.files || []))
    }
    for (const type of ['dragover', 'dragleave', 'drop']) box.addEventListener(type, drag)
    line.appendChild(add)
    line.appendChild(picker)
  }
  line.appendChild(area)
  line.appendChild(go)
  box.appendChild(chips)
  box.appendChild(line)
  box.appendChild(status)
  el.appendChild(box)
  if (slotButton) el.appendChild(slotButton)
  paintFiles()
  refresh()
  grow()
  if ((put || state.focused) && area.focus) area.focus({ preventScroll: !put })
}

// ── following the last message ────────────────────────────────────────────────────────────────
/** What was seen of each conversation: kept across the redraws of the page. */
const followedConversations = new Map()
const conversationIdOf = (el) => {
  const m = /(?:^|\s)mateu-conv-([\w-]+)/.exec(el.className || '')
  return m ? m[1] : ''
}
const conversationBoxSlot = (doc, id) => (doc.querySelector ? doc.querySelector('[data-mateu-conversation-box="' + id + '"]') : null)

function toConversationEnd(el) {
  el.scrollTop = el.scrollHeight
  followedConversations.set(conversationIdOf(el), { top: el.scrollTop, height: el.scrollHeight, away: false })
}

/** The person sends something: the end is followed again. */
export function followToEnd(doc, conversationId) {
  if (!conversationId) return
  followedConversations.delete(conversationId)
  const el = doc.querySelector && doc.querySelector('.mateu-conv-' + conversationId)
  if (el) toConversationEnd(el)
}

/** Fills the height left on the page (above the box), stays at the end unless the person went up,
 *  and shows the way back to it. */
export function settleConversation(doc, el, win = typeof window !== 'undefined' ? window : null) {
  const id = conversationIdOf(el)
  const slot = conversationBoxSlot(doc, id)
  if (slot && win && el.getBoundingClientRect && el.style && el.className.includes('mateu-conversation-fill')) {
    const top = el.getBoundingClientRect().top + (win.scrollY || 0)
    const below = (slot.offsetHeight || 64) + 24
    const height = Math.max(240, Math.round(win.innerHeight - top - below)) + 'px'
    if (el.style.height !== height) el.style.height = height
  }
  const seen = followedConversations.get(id)
  if (!seen || !seen.away) toConversationEnd(el)
  else if (el.scrollTop !== seen.top) el.scrollTop = seen.top
  paintLatest(doc, el, slot)
}

function paintLatest(doc, el, slot) {
  if (!slot) return
  const away = !!(followedConversations.get(conversationIdOf(el)) || {}).away
  let button = slot.__mateuLatest
  if (away && !button) {
    button = doc.createElement('button')
    button.setAttribute('type', 'button')
    button.className = 'mateu-box-latest'
    button.textContent = chromeText('latestMessages')
    button.addEventListener('click', () => { toConversationEnd(el); paintLatest(doc, el, slot) })
    slot.__mateuLatest = button
    slot.appendChild(button)
  } else if (!away && button) {
    if (button.remove) button.remove()
    slot.__mateuLatest = null
  }
}

export function installConversations(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuConversations || typeof MutationObserver === 'undefined') return
  doc.__mateuConversations = true
  const win = typeof window !== 'undefined' ? window : null
  let pending = false
  const settle = () => {
    pending = false
    for (const el of doc.querySelectorAll('[data-mateu-message-box]')) fillMessageBox(doc, el)
    for (const el of doc.querySelectorAll('.mateu-conversation')) settleConversation(doc, el)
  }
  const soon = () => {
    if (pending) return
    pending = true
    if (win && win.requestAnimationFrame) win.requestAnimationFrame(settle)
    else setTimeout(settle, 0)
  }
  new MutationObserver(soon).observe(doc.body || doc.documentElement, { subtree: true, childList: true, characterData: true,
    attributes: true, attributeFilter: ['data-mateu-message-box', 'data-mateu-html', 'class'] })
  let movedAt = 0
  const conversationOf = (target) => target && target.closest && target.closest('.mateu-conversation')
  for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) {
    doc.addEventListener(type, (e) => { if (conversationOf(e.target)) movedAt = Date.now() }, { capture: true, passive: true })
  }
  doc.addEventListener('scroll', (e) => {
    const el = conversationOf(e.target)
    if (!el || el !== e.target) return
    const id = conversationIdOf(el)
    const spot = { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
    followedConversations.set(id, mateuBundleResolver.scrolledTo(followedConversations.get(id) || mateuBundleResolver.followingStart,
      spot, Date.now() - movedAt < 300))
    paintLatest(doc, el, conversationBoxSlot(doc, id))
  }, true)
  if (win && win.addEventListener) win.addEventListener('resize', soon)
  soon()
}
