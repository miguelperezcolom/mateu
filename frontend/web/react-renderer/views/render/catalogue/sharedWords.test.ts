import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CUSTOM_COMPONENT_REGISTRY, customComponentType, unsupportedText } from '../../../../monorepo/libs/mateu/src/mateu/ui/infra/ui/renderers/unsupportedText.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('a custom component nobody registered says what it says on Vaadin', () => {
  assert.equal(unsupportedText(customComponentType('seat-map'), CUSTOM_COMPONENT_REGISTRY),
    '⚠ Component “CustomComponent:seat-map” is not supported by the “custom-component-registry” renderer yet.')
  const view = read('./custom.tsx')
  assert.match(view, /unsupportedText\(type, CUSTOM_COMPONENT_REGISTRY\)/)
  assert.doesNotMatch(view, /is not registered on this renderer/)
})

test('the action panel names its switch as the docs do, from the shared catalogue', () => {
  assert.match(read('./status/menus.tsx'), /tx\('hideUnpopulated'\)/)
  assert.match(read('../../../../monorepo/libs/mateu/src/mateu/ui/infra/ui/chromeTexts.ts'), /hideUnpopulated: 'Hide unpopulated'/)
})
