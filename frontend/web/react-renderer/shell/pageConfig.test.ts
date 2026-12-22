import { test } from 'node:test'
import assert from 'node:assert/strict'
import { baseUrlOfPage, locationOfRoute, routeBaseOfPage, routeOfLocation } from './pageConfig.ts'

/** A page with an optional <mateu-ui baseUrl>, mount div (data-base-url or none) and mateu-backend meta. */
function page({ ui, div, meta }: { ui?: string; div?: string | null; meta?: string }): Document {
  const el = (attrs: Record<string, string>) => ({ getAttribute: (n: string) => (n in attrs ? attrs[n] : null) })
  return {
    location: { search: '' },
    querySelector: (sel: string) => {
      if (sel === 'mateu-ui') return ui == null ? null : el({ baseUrl: ui })
      if (sel === 'meta[name="mateu-backend"]') return meta == null ? null : el({ content: meta })
      return null
    },
    getElementById: () => (div === undefined ? null : el(div === null ? {} : { 'data-base-url': div })),
  } as unknown as Document
}

test('a page a server wrote: its <mateu-ui baseUrl> is both the backend and where the routes live', () => {
  const doc = page({ ui: '/crm/x/', meta: 'https://api.example.com' })
  assert.equal(baseUrlOfPage(doc, 'mateu-primer'), '/crm/x')
  assert.equal(routeBaseOfPage(doc, 'mateu-primer'), '/crm/x')
})

test('the dev page: the mount div names the mount, even blank', () => {
  const doc = page({ div: '', meta: 'https://api.example.com' })
  assert.equal(baseUrlOfPage(doc, 'mateu-primer'), '')
  assert.equal(routeBaseOfPage(doc, 'mateu-primer'), '')
})

test('the deployable page: the meta tag names the backend, the routes stay at the site root', () => {
  const doc = page({ div: null, meta: 'https://api.example.com/crm/' })
  assert.equal(baseUrlOfPage(doc, 'mateu-primer'), 'https://api.example.com/crm')
  assert.equal(routeBaseOfPage(doc, 'mateu-primer'), '')
  assert.equal(routeOfLocation('/products/12', routeBaseOfPage(doc, 'mateu-primer')), 'products/12')
  assert.equal(locationOfRoute('products/12', routeBaseOfPage(doc, 'mateu-primer')), '/products/12')
})

test('the deployable page with an empty meta: same origin', () => {
  assert.equal(baseUrlOfPage(page({ div: null, meta: '' }), 'mateu-ui5'), '')
})

test('an unsafe meta value is ignored (same rule as Vaadin)', () => {
  const warn = console.warn
  console.warn = () => {}
  try {
    assert.equal(baseUrlOfPage(page({ div: null, meta: 'javascript:alert(1)' }), 'mateu-slds'), '')
  } finally {
    console.warn = warn
  }
})

test('a route the server spells with the mount is not put under it again (an @UI("/sideways") page)', () => {
  assert.equal(locationOfRoute('/sideways/s03', '/sideways'), '/sideways/s03')
  assert.equal(locationOfRoute('/sideways', '/sideways'), '/sideways')
  assert.equal(locationOfRoute('s03', '/sideways'), '/sideways/s03')
  assert.equal(locationOfRoute('/sidewaysmore', '/sideways'), '/sideways/sidewaysmore')
})
