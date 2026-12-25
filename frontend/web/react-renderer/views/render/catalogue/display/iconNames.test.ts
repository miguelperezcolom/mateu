import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { GENERIC_ICON, isIconToken, kitIconNameOf, WEB_TO_KIT } from './iconNames.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const ROOT = '../../../../../../../'
const APPS = ROOT + 'frontend/web/monorepo/apps/'
// every name an application can write: Java's IconKey
const ALL = [...read(ROOT + 'backend/shared/uidl/src/main/java/io/mateu/uidl/interfaces/IconKey.java').matchAll(/\("(vaadin:[^"]+)"\)/g)].map((m) => m[1]!)

// the names with nothing close in the design systems' sets: they draw the generic icon. A new
// IconKey fails here until it gets an icon of its own or is accepted in this list.
const GENERIC = ['absolute-position', 'adobe-flash', 'alt', 'alt-a', 'anchor', 'area-select', 'boat', 'button', 'controller', 'copyright',
  'corner-lower-left', 'corner-lower-right', 'corner-upper-left', 'corner-upper-right', 'ctrl', 'ctrl-a', 'dental-chair', 'disc', 'drop',
  'elastic', 'esc', 'esc-a', 'flip-v', 'gamepad', 'glass', 'golf', 'input', 'keyboard', 'keyboard-o', 'magnet', 'margin', 'margin-bottom',
  'margin-left', 'margin-right', 'margin-top', 'microphone', 'native-button', 'option', 'option-a', 'orientation', 'padding',
  'padding-bottom', 'padding-left', 'padding-right', 'padding-top', 'shift', 'square-shadow', 'sword', 'teeth', 'tooth', 'vaadin-h', 'vaadin-v']

test('every icon name of the wire has an icon, or is in the list that draws the generic one', () => {
  assert.ok(ALL.length > 600, `${ALL.length} names read`)
  assert.ok(ALL.every(isIconToken), 'every name reads as a name, so an unknown one draws the generic icon')
  assert.deepEqual(ALL.filter((t) => !kitIconNameOf(t)).map((t) => t.slice('vaadin:'.length)).sort(), [...GENERIC].sort())
})

test('Bed, Car and Coffee draw their own icon; an emoji is not a name; a name out of Object is not one', () => {
  assert.deepEqual(['vaadin:bed', 'vaadin:car', 'vaadin:coffee'].map(kitIconNameOf), ['Bed', 'Car', 'Coffee'])
  assert.equal(isIconToken('🛏'), false)
  assert.equal(kitIconNameOf('vaadin:constructor'), null)
})

test('the three kits have every icon the map names', () => {
  const names = [...new Set([...Object.values(WEB_TO_KIT), GENERIC_ICON])]
  const own = (src: string) => new Set([...src.matchAll(/export const (\w+)Icon\b/g)].map((m) => m[1]))
  for (const kit of ['ui5', 'slds']) {
    const has = own(read(`${APPS}${kit}/src/kit/icons.tsx`))
    assert.deepEqual(names.filter((n) => !has.has(n)), [], kit)
  }
  const primer = own(read(`${APPS}primer/src/kit/icons.ts`))
  const octicons = new URL(`${APPS}primer/node_modules/@primer/octicons-react/dist/index.esm.mjs`, import.meta.url)
  if (existsSync(octicons)) {
    const exported = readFileSync(octicons, 'utf8')
    assert.deepEqual(names.filter((n) => !primer.has(n) && !new RegExp(`\\b${n}Icon\\b`).test(exported)), [], 'primer')
  }
})

test('every glyph a kit asks its design system for exists there', () => {
  const sprite = new URL(`${APPS}slds/node_modules/@salesforce-ux/design-system/assets/icons/utility-sprite/svg/symbols.svg`, import.meta.url)
  if (existsSync(sprite)) {
    const ids = new Set([...readFileSync(sprite, 'utf8').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]))
    assert.deepEqual([...read(`${APPS}slds/src/kit/icons.tsx`).matchAll(/= utility\('([^']+)'\)/g)].map((m) => m[1]).filter((n) => !ids.has(n)), [], 'slds')
  }
  const ui5 = read(`${APPS}ui5/src/kit/icons.tsx`)
  const imported = new Set([...ui5.matchAll(/webcomponents-icons\/dist\/([\w-]+)\.js'/g)].map((m) => m[1]))
  assert.deepEqual([...ui5.matchAll(/= sapIcon\('([^']+)'\)/g)].map((m) => m[1]).filter((n) => !imported.has(n)), [], 'ui5: used and not imported')
})
