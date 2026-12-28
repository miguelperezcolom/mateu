// What a view does, read from its metadata: its actions, what starts them, its rules and where it takes data from. Pure.

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const list = (v) => (Array.isArray(v) ? v.filter(isObject) : [])

/** A source: who it is for, what it fills, and the call. */
const callOf = (s) => (s.ref ? `source “${s.ref}”` : `${(s.method || 'GET').toUpperCase()} ${s.url ?? ''}`.trim()) + (s.proxy ? ', through the server' : '')

function actionKind(a) {
  if (a.restAction) return `REST call: ${callOf(a.restAction.source ?? {})}${a.restAction.forEachSelectedRow ? ', once per selected row' : ''}`
  if (list(a.commands).length) return `Flow in the browser: ${list(a.commands).map((c) => c.type ?? 'step').join(' → ')}`
  if (a.js) return 'JavaScript in the browser'
  if (a.customEvent) return `Event: ${a.customEvent.name ?? ''}`
  if (a.href) return `Opens ${a.href}`
  return a.sse ? 'Runs on the server, as a stream' : 'Runs on the server'
}
const FLAGS = [['confirmationRequired', 'asks first'], ['validationRequired', 'validates first'], ['rowsSelectedRequired', 'needs selected rows'], ['background', 'in the background'], ['idempotent', 'can be repeated']]

const WHEN = {
  OnLoad: (t) => `When it loads${t.timeoutMillis ? `, after ${t.timeoutMillis} ms` : ''}${t.times > 1 ? `, ${t.times} times` : t.times < 0 ? ', again and again' : ''}`,
  OnValueChange: (t) => (t.propertyName ? `When ${t.propertyName} changes` : 'When any value changes'),
  OnSuccess: (t) => `When ${t.calledActionId ?? 'an action'} succeeds`,
  OnError: (t) => `When ${t.calledActionId ?? 'an action'} fails`,
  OnCustomEvent: (t) => `When the event ${t.eventName ?? ''} arrives${t.from ? ` from ${t.from}` : ''}`,
  AutoSave: (t) => `After a change${t.debounceMillis ? `, ${t.debounceMillis} ms later` : ''}`,
}

/** {actions, triggers, rules, validations, sources}: each {title, note, action?, json}. Views inside are not included. */
export function behaviourOf(root) {
  const isServer = root?.type === 'ServerSide'
  return {
    triggers: list(isServer && root.triggers).map((t) => ({ title: (WHEN[t.type] ?? (() => t.type ?? 'Trigger'))(t), note: t.condition ? `if ${t.condition}` : '', action: t.actionId, json: t })),
    actions: list(isServer && root.actions).map((a) => ({ title: a.id || 'No id', note: [actionKind(a), ...FLAGS.filter(([k]) => a[k]).map(([, text]) => text), a.shortcut ? `shortcut ${a.shortcut}` : ''].filter(Boolean).join(' · '), run: a.id, json: a })),
    rules: list(isServer && root.rules).map((r) => ({ title: r.filter && r.filter !== 'true' ? `If ${r.filter}` : 'Always', note: [r.action, r.fieldName, r.fieldAttribute && r.fieldAttribute !== 'none' ? r.fieldAttribute : '', r.expression ? `= ${r.expression}` : r.value !== null && r.value !== undefined ? `= ${JSON.stringify(r.value)}` : ''].filter(Boolean).join(' '), action: r.actionId || undefined, json: r })),
    validations: list(isServer && root.validations).map((v) => ({ title: v.fieldId || 'The whole form', note: [v.condition, v.message].filter(Boolean).join(' · '), json: v })),
    sources: sourcesOf(root),
  }
}

/** Every declared source under `root`, with the component and the property it feeds. */
export function sourcesOf(root) {
  const found = []
  const visit = (json, owner, key) => {
    if (Array.isArray(json)) { json.forEach((v) => visit(v, owner, key)); return }
    if (!isObject(json) || (json !== root && json.type === 'ServerSide')) return
    if (/source$/i.test(key) && key !== 'source' && (json.url || json.ref)) { found.push({ title: `${owner}, ${key}`, note: callOf(json), json }); return }
    if (key === 'source' && (json.url || json.ref)) { found.push({ title: owner, note: callOf(json), json }); return }
    const meta = isObject(json.metadata) ? json.metadata : undefined
    if (meta?.type) owner = [meta.type, meta.fieldId ?? json.id ?? ''].filter(Boolean).join(' #')
    for (const [k, v] of Object.entries(json)) {
      if (k === 'initialData' || !v || typeof v !== 'object') continue
      if (k === 'actions' && json === root) { list(v).forEach((a) => visit(a, `Action ${a.id}`, '')); continue }
      if (k === 'restSources') { for (const s of list(v)) if (s.source) found.push({ title: s.name ?? 'Source', note: `${callOf(s.source)}, in the app's catalogue`, json: s }); continue }
      visit(v, k === 'load' ? `${owner}, when it is needed` : owner, k)
    }
  }
  visit(root, 'View', '')
  return found
}

export const countOf = (b) => Object.values(b).reduce((n, items) => n + items.length, 0)
