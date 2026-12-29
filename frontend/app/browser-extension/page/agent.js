// The only code that runs in the page, through devtools.inspectedWindow.eval: it reads the marks Mateu
// leaves (data-mateu-type / data-mateu-id), what the Vaadin renderers' views hold, and draws the highlight: one
// element of its own, taken away as soon as it is not needed. It changes the app only when a value is edited
// in the panel (`set`).
//
// Self-contained on purpose: the panel sends the text of this function, so it can use nothing outside it.
export function pageAgent(command, arg, selected) {
  const KEY = '__mateu_devtools__'
  let my = window[KEY]
  if (!my) {
    my = { ids: new WeakMap(), refs: new Map(), next: 1, pick: null, picked: null }
    Object.defineProperty(window, KEY, { value: my, enumerable: false, configurable: true })
  }
  const TYPE = 'data-mateu-type'
  const isView = (el) => (el.localName === 'mateu-component' || el.localName === 'mateu-ux')
  const isMark = (el) => el.nodeType === 1 && (el.hasAttribute(TYPE) || isView(el))
  const handle = (el) => {
    let h = my.ids.get(el)
    if (!h) { h = my.next++; my.ids.set(el, h); my.refs.set(h, new WeakRef(el)) }
    return h
  }
  const element = (h) => { const el = my.refs.get(h)?.deref(); return el?.isConnected ? el : null }
  const parentOf = (el) => el.parentElement ?? (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null)
  const nearest = (el) => { while (el && !isMark(el)) el = parentOf(el); return el }

  const nodesOf = (el, type) => {
    const make = (kind, t, id) => ({ h: 0, kind, type: t, id: id || '', tag: el.localName, children: [] })
    return type ? make('component', type, el.getAttribute('data-mateu-id')) : make('view', '', el.id)
  }
  const tree = () => {
    const roots = []
    const visit = (root, into) => {
      for (const el of root.children) {
        let below = into
        const type = el.getAttribute(TYPE)
        if (isView(el)) {
          // a view can carry the mark of the component it stands for too: two lines, one element
          const view = nodesOf(el, '')
          view.h = 'v' + handle(el)
          below.push(view); below = view.children
        }
        if (type) {
          const node = nodesOf(el, type)
          node.h = 'c' + handle(el)
          below.push(node); below = node.children
        }
        if (el.shadowRoot) visit(el.shadowRoot, below)
        visit(el, below)
      }
    }
    if (document.documentElement) visit(document, roots)
    return roots
  }

  const removeBox = () => { clearTimeout(my.boxTimer); my.box?.remove(); my.box = null }
  const highlight = (el, name) => {
    // if the developer tools are closed nobody asks to take it away
    clearTimeout(my.boxTimer)
    my.boxTimer = setTimeout(removeBox, 10000)
    const rect = el && boxOf(el)
    if (!rect) { removeBox(); return }
    if (!my.box) {
      const box = document.createElement('div')
      const label = document.createElement('div')
      box.setAttribute('aria-hidden', 'true')
      Object.assign(box.style, { position: 'fixed', zIndex: '2147483647', pointerEvents: 'none', boxSizing: 'border-box', margin: '0', padding: '0', background: 'rgba(37, 99, 235, 0.14)', outline: '1px solid rgb(37, 99, 235)', border: '0' })
      Object.assign(label.style, { position: 'absolute', left: '0', whiteSpace: 'nowrap', background: 'rgb(30, 41, 59)', color: '#fff', font: '11px/18px ui-monospace, Menlo, Consolas, monospace', padding: '0 6px', borderRadius: '2px' })
      box.append(label)
      my.box = box
    }
    // inside an open modal dialog only what is in the top layer shows above it
    if (my.box.parentNode !== document.documentElement) document.documentElement.append(my.box)
    if (typeof my.box.showPopover === 'function') {
      my.box.popover = 'manual'
      Object.assign(my.box.style, { right: 'auto', bottom: 'auto', overflow: 'visible' })
      try { if (my.box.matches(':popover-open')) my.box.hidePopover(); my.box.showPopover() } catch { /* the page is being replaced */ }
    }
    Object.assign(my.box.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' })
    const label = my.box.firstChild
    label.textContent = name || [el.getAttribute(TYPE) || 'View', el.getAttribute('data-mateu-id') || ''].filter(Boolean).join(' #')
    Object.assign(label.style, rect.top >= 20 ? { bottom: '100%', top: 'auto' } : { top: '0', bottom: 'auto' })
  }
  // display: contents has no box of its own: what it holds does
  const boxOf = (el) => {
    let rect = el.getBoundingClientRect()
    if (rect.width || rect.height) return rect
    const range = document.createRange()
    range.selectNodeContents(el.shadowRoot ?? el)
    rect = range.getBoundingClientRect()
    return rect.width || rect.height ? rect : null
  }

  const stopPicking = () => { clearTimeout(my.pickTimer); my.pick?.abort(); my.pick = null; removeBox() }
  // the panel asks several times a second while it picks: when it stops asking, it is gone
  const keepPicking = () => { clearTimeout(my.pickTimer); my.pickTimer = setTimeout(stopPicking, 5000) }
  const startPicking = () => {
    stopPicking()
    my.picked = null
    my.pick = new AbortController()
    keepPicking()
    const options = { capture: true, signal: my.pick.signal }
    const under = (event) => nearest(event.composedPath().find((n) => n.nodeType === 1))
    const swallow = (event) => { event.preventDefault(); event.stopImmediatePropagation() }
    window.addEventListener('pointermove', (event) => highlight(under(event)), options)
    for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchend']) window.addEventListener(name, swallow, { ...options, passive: false })
    window.addEventListener('click', (event) => {
      swallow(event)
      const el = under(event)
      stopPicking()
      my.picked = el ? handleOf(el) : 'none'
    }, options)
    window.addEventListener('keydown', (event) => { if (event.key === 'Escape') { swallow(event); stopPicking(); my.picked = 'cancelled' } }, options)
  }
  const handleOf = (el) => (el.hasAttribute(TYPE) ? 'c' : 'v') + handle(el)
  const byHandle = (h) => element(Number(String(h).slice(1)))

  // ── what a view holds now: the Vaadin renderers keep it in their <mateu-component>
  const text = (v) => JSON.stringify(v) ?? 'undefined'
  const isLive = (el) => el?.localName === 'mateu-component' && el.component && typeof el.component === 'object'
  const liveOf = (handles) => handles.map(byHandle).find(isLive)
  const held = (el, kind) => (kind === 'metadata' ? el.component : kind === 'state' ? { ...el.component.initialData, ...el.state } : { ...el.data })
  const at = (value, path) => path.reduce((v, key) => (v !== null && typeof v === 'object' && Object.hasOwn(v, key) ? v[key] : undefined), value)
  // copies only what is on the way: the app sees new objects there, and the same ones elsewhere
  const withValue = (value, [key, ...rest], next) => {
    const copy = Array.isArray(value) ? [...value] : { ...value }
    copy[key] = rest.length ? withValue(value[key], rest, next) : next
    return copy
  }
  const target = (edit) => { const el = liveOf(edit.handles); return el && (el.component.serverSideType ?? '') === edit.type ? el : undefined }

  switch (command) {
    case 'live': {
      const el = liveOf(arg)
      const app = document.querySelector('mateu-ux') ?? el
      try {
        return JSON.stringify({ view: el ? { type: el.component.serverSideType ?? '', state: held(el, 'state'), data: held(el, 'data') } : null,
          app: el || app?.appState ? { state: { ...(app?.appState ?? el?.appState) }, data: { ...(app?.appData ?? el?.appData) } } : null })
      } catch { return 'null' } // something that is not JSON, a file being chosen for example
    }
    case 'component': { const el = byHandle(arg); try { return JSON.stringify(el?.component ?? el?.fragment?.component ?? null) } catch { return 'null' } }
    case 'holds': return JSON.stringify(arg.map((edit) => { const el = target(edit); return !!el && text(at(held(el, edit.kind), edit.path)) === text(edit.after) }))
    case 'set': {
      const el = target(arg)
      if (!el || !arg.path.length || text(at(held(el, arg.kind), arg.path)) !== text(arg.before)) return 'false' // it is not what the panel shows any more
      const next = withValue(held(el, arg.kind), arg.path, arg.after)
      if (arg.kind === 'metadata') el.component = next
      else if (arg.kind === 'data') { el.data = next; if ('_lastFragmentData' in el) el._lastFragmentData = next }
      // as a value the user typed: it goes with the next action. Nothing is sent now, not even an autosave
      else if (typeof el.adoptEditedState === 'function') el.adoptEditedState(arg.path[0], next)
      else el.state = next
      el.requestUpdate?.()
      return 'true'
    }
    case 'tree': { const roots = tree(); return JSON.stringify({ roots, href: window.location?.href, isMateu: roots.length > 0 || !!document.querySelector('mateu-ui, mateu-ux, meta[name="mateu-app"], [data-mateu-type]') }) }
    // the manifest of an app exported as static files, which the page names and has already loaded: the browser gives the
    // copy it keeps. Firefox does not hand a file of this size to an extension that watches the requests
    case 'bundle': {
      if (document.readyState === 'loading') return JSON.stringify({ waiting: true })
      const named = document.querySelector('mateu-ui')?.getAttribute('bundleUrl')
      if (!named) return 'null'
      if (!my.bundle) {
        const bundle = my.bundle = { url: new URL(named, document.baseURI).href, waiting: true }
        fetch(bundle.url, { cache: 'force-cache' }).then((r) => (r.ok ? r.text() : '')).catch(() => '').then((content) => { bundle.text = content; bundle.waiting = false })
      }
      return JSON.stringify(my.bundle)
    }
    case 'document': return JSON.stringify(performance.timeOrigin)
    case 'highlight': highlight(arg == null ? null : byHandle(arg)); return 'null'
    case 'show': byHandle(arg)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); highlight(byHandle(arg)); return 'null'
    case 'pick': startPicking(); return 'null'
    case 'stop': stopPicking(); return 'null'
    case 'picked': { if (my.pick) keepPicking(); const picked = my.picked; my.picked = null; return JSON.stringify({ picked, picking: !!my.pick }) }
    case 'selected': { const el = selected?.nodeType ? nearest(selected.nodeType === 1 ? selected : parentOf(selected) ?? selected.getRootNode().host) : null; return JSON.stringify(el ? handleOf(el) : null) }
    // the ids of the password fields on the page: their values are never shown (core/redact.js)
    case 'secrets': {
      const ids = new Set()
      const visit = (root) => {
        for (const el of root.children) {
          if ((el.localName === 'input' && el.type === 'password') || el.localName === 'vaadin-password-field') {
            for (let at = el, n = 0; at && n < 12; at = parentOf(at), n++) {
              for (const id of [at.id, at.getAttribute('name'), at.getAttribute('data-mateu-id')]) if (id) ids.add(id)
              if (at.getAttribute(TYPE) === 'FormField') break
            }
          }
          if (el.shadowRoot) visit(el.shadowRoot)
          visit(el)
        }
      }
      visit(document)
      return JSON.stringify([...ids])
    }
    // a NEW visit, not a reload: a reload keeps the page structures Mateu holds for the tab, and what
    // comes from there is in no answer
    case 'reload': if (location.hash) location.reload(); else location.assign(location.href); return 'null'
    case 'bye': stopPicking(); delete window[KEY]; return 'null'
    default: return 'null'
  }
}

/** The expression that runs `command` in the page. `$0` is the Elements panel's selection. */
export const agentCall = (command, arg = null) =>
  `(${pageAgent})(${JSON.stringify(command)}, ${JSON.stringify(arg)}, ${command === 'selected' ? '$0' : 'null'})`
