// The recording: what the page asked its Mateu servers and what they answered, already without credentials.
import { Model } from './core/model.js'
import { readBundle } from './core/bundle.js'
import { readRequest, wireOf } from './core/requests.js'
import { passwordFieldsOf, redact, redactText } from './core/redact.js'
import { agentCall } from './page/agent.js'

const MAX_ENTRIES = 300
const CONTENT_TIMEOUT = 5000
const PAGE_TIMEOUT = 4000

export class Recorder extends EventTarget {
  constructor(api) {
    super()
    this.api = api
    this.entries = [] // requests, and {page: true} where the page was loaded
    this.model = new Model()
    this.seq = 0
    this.secretFields = new Set()
    this.queue = Promise.resolve()
  }

  start() {
    const { network } = this.api.devtools
    void this.#learnSecrets()
    network.onRequestFinished.addListener((entry) => {
      if (!wireOf(entry?.request?.url)) return
      const content = this.#contentOf(entry) // asked for now: the browser may drop it later
      this.#enqueue(async () => {
        await this.#learnSecrets()
        const request = readRequest(entry, await content, this.secretFields)
        if (!request) return
        request.seq = ++this.seq
        this.#add(request)
        this.model.apply(request)
      })
    })
    network.onNavigated.addListener((url) => {
      const at = Date.now()
      this.#enqueue(() => this.#navigated(redactText(String(url)), at))
    })
    this.#enqueue(async () => { this.document = await this.#documentId() })
  }

  /** Browsers also call a change of url within the app a navigation: only a new document has lost its views. */
  async #navigated(url, startedAt) {
    const document = await this.#documentId()
    if (document !== undefined && document === this.document) return
    this.document = document
    this.bundle = this.shownAt = undefined
    this.model.reset()
    this.#add({ page: true, seq: ++this.seq, url, startedAt })
  }

  /** While a page is being replaced there is nothing to ask yet: it is asked again. */
  async #documentId() {
    for (let i = 0; i < 20; i++) {
      try { return await this.page('document') } catch { await new Promise((done) => setTimeout(done, 50)) }
    }
    return undefined
  }

  /** The page is at `href`. In a static app no request says so: its screen is in the bundle the page loaded. */
  async visit(href) {
    const { document } = this
    if (this.bundle === undefined) {
      const read = await this.page('bundle').catch(() => ({ waiting: true }))
      if (read?.waiting || document !== this.document) return
      this.bundle = read && readBundle(read.url, read.text)
    }
    const place = this.bundle?.pathOf(href)
    const at = place && JSON.stringify(place)
    if (!place || at === this.shownAt) return
    this.shownAt = at
    const { url } = this.bundle
    const answers = this.bundle.answers(place)
    if (!answers.length) return
    this.#enqueue(async () => {
      if (document !== this.document) return
      for (const answer of answers) {
        // the shell stays when the screen changes
        if (answer.fragments[0]?.component?.metadata?.type === 'App' && this.model.hasApp()) continue
        const answered = this.#clean(answer)
        const request = {
          kind: 'bundle', url: redactText(url), method: 'GET', startedAt: Date.now(), status: 200, size: new TextEncoder().encode(JSON.stringify(answer)).length, route: redactText(place.path), action: '', isLoad: true,
          sentNote: 'Nothing was sent. The page took this answer from its static bundle, which it loaded at the start.', answered, answeredNote: '', increments: [answered], seq: ++this.seq,
        }
        this.#add(request)
        this.model.apply(request)
      }
    })
  }

  clear() {
    this.entries = []
    this.#changed()
  }

  find(seq) { return this.entries.find((e) => e.seq === seq && !e.page) }

  /** Runs a command of page/agent.js in the page. Rejects when the page cannot be read. */
  page(command, arg) {
    return new Promise((resolve, reject) => {
      // a page being replaced may never answer: it is asked again
      setTimeout(() => reject(new Error('The page did not answer')), PAGE_TIMEOUT)
      this.api.devtools.inspectedWindow.eval(agentCall(command, arg), (result, error) => {
        if (error && (error.isError || error.isException)) { reject(new Error(error.description || error.value || error.code || 'The page cannot be read')); return }
        try { resolve(JSON.parse(result ?? 'null')) } catch (e) { reject(e) }
      })
    })
  }

  /** What the views hold now, for renderers that say it: {view: {type, state, data}, app: {state, data}}. */
  async live(handles) { return this.#clean(await this.page('live', handles)) }

  /** Reads a view from the page: the only way when its answer was not recorded. */
  async readView(handle, id) {
    const json = this.#clean(await this.page('component', handle))
    if (json) this.model.adopt(id, json)
    return !!json
  }

  #clean(json) {
    passwordFieldsOf(json, this.secretFields)
    return redact(json, this.secretFields)
  }

  #enqueue(work) {
    this.queue = this.queue.then(work).catch((error) => console.error('Mateu: a request could not be read', error)).then(() => this.#changed())
  }

  #add(entry) {
    this.entries.push(entry)
    if (this.entries.length > MAX_ENTRIES) this.entries.splice(0, this.entries.length - MAX_ENTRIES)
  }

  #changed() { this.dispatchEvent(new Event('change')) }

  /** The password fields on the page: the form may have been drawn before the recording started. */
  async #learnSecrets() {
    try { for (const id of await this.page('secrets')) this.secretFields.add(id) } catch { /* no page to read */ }
  }

  #contentOf(entry) {
    return new Promise((resolve) => {
      const late = setTimeout(() => resolve(undefined), CONTENT_TIMEOUT)
      const done = (text) => { clearTimeout(late); resolve(text) }
      try {
        entry.getContent((content, encoding) => done(encoding === 'base64' && content ? decode(content) : content ?? undefined))
      } catch { done(undefined) }
    })
  }
}

function decode(base64) {
  try { return new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))) } catch { return undefined }
}
