// An app exported as static files answers its own screens: the page loads one manifest at the start, with what the
// server would have answered to each route. This reads that file and says what a route got. Pure: no browser API.
import { parseJson } from './requests.js'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const trim = (path) => path.replace(/^\/+|\/+$/g, '')
const segments = (path) => (trim(path) ? trim(path).split('/') : [])
const decoded = (s) => { try { return decodeURIComponent(s) } catch { return s } }

/** A request that can be a bundle's manifest. A web app manifest has the same name: what is inside tells them apart. */
export const isManifestUrl = (url) => { try { return /\/manifest\.json$/.test(new URL(url).pathname) } catch { return false } }

/** The parameters of `pattern` (`/orders/:id`) in `path`, or null when it is another route. */
function paramsOf(pattern, path) {
  const [want, have] = [segments(pattern), segments(path)]
  if (want.length !== have.length) return null
  const params = {}
  for (let i = 0; i < want.length; i++) {
    if (/^:./.test(want[i])) params[want[i].slice(1)] = decoded(have[i])
    else if (want[i] !== have[i]) return null
  }
  return params
}

/** The route of `list` for a path: a literal one goes before one with parameters. */
function routeFor(list, path) {
  let best
  for (const item of list) {
    const params = typeof item?.route === 'string' ? paramsOf(item.route, path) : null
    if (params && (!best || Object.keys(params).length < Object.keys(best.params).length)) best = { item, params }
  }
  return best
}

/** `values` with `defaults` where it has none: a null is no value. */
const filled = (defaults, values) => ({ ...values, ...Object.fromEntries(Object.entries(defaults ?? {}).filter(([k]) => values?.[k] === null || values?.[k] === undefined)) })

/** {shell, screen} for each route of the manifest's text, or null when the text is not a bundle's manifest. */
export function readBundle(url, text) {
  const manifest = parseJson(text)
  if (!Array.isArray(manifest?.entries) || !manifest.entries.some((e) => typeof e?.json === 'string' && 'syncPath' in e)) return null
  const { origin, pathname } = new URL(url)
  const base = origin + pathname.replace(/\/manifest\.json$/, '')
  const entries = manifest.entries.filter((e) => e?.json && e.ok !== false)
  const registry = Array.isArray(manifest.routes?.routes) ? manifest.routes.routes : []
  const isShell = (answer) => answer?.fragments?.[0]?.component?.metadata?.type === 'App'

  /** The path inside the app of a page's address, or null when the page is not under the bundle. */
  const pathOf = (href) => {
    const at = new URL(href)
    const whole = at.origin + at.pathname
    return whole === base || whole.startsWith(base + '/') ? { path: '/' + trim(whole.slice(base.length)), query: Object.fromEntries(at.searchParams) } : null
  }

  return {
    url,
    pathOf,
    /** What the bundle answers for a path: [the app's shell, the screen], those it has. */
    answers({ path, query }) {
      const found = routeFor(entries, path)
      if (!found) return []
      const own = parseJson(found.item.json)
      const content = parseJson(found.item.contentJson)
      const root = isShell(own) ? own : parseJson(entries.find((e) => trim(e.route ?? '') === '')?.json)
      const screen = content ?? (isShell(own) ? undefined : own)
      const declared = routeFor(registry, path)?.item ?? {}
      const fixed = declared.fixedParams ?? {}
      // the values of the route, in the order the browser gives them: fixed, path, query, answer, seeds
      const values = (v) => ({ ...filled(filled(declared.defaultParams, declared.state), v), ...query, ...found.params, ...fixed })
      // it was exported with a placeholder for each parameter of the path
      const born = (c) => (isObject(c?.initialData) ? { ...c, initialData: { ...c.initialData, ...found.params } } : c)
      const withValues = (answer) => ({
        ...answer,
        fragments: (answer.fragments ?? []).map((f) => (isObject(f) ? { ...f, component: born(f.component), state: values(f.state), data: values(f.data) } : f)),
      })
      return [isShell(root) ? root : undefined, screen && withValues(screen)].filter(Boolean)
    },
  }
}
