// The probe runs this module beside the freshly compiled SDK in a temporary directory.
import { readFileSync, writeFileSync } from 'node:fs'
import { MateuTest } from '@mateu-io/server/testing'

const local = name => new URL(name, import.meta.url)
const { pages, tests } = JSON.parse(readFileSync(local('cases.json')))
for (const [id, file, route, shell, row] of pages) {
  const app = MateuTest.start(Object.values(await import(file)))
  const result = []
  if (shell) {
    result.push(await app.exchange({ route, consumedRoute: '' }))
  } else {
    const page = await app.open(route)
    result.push(page.component, page.state)
    if (id === 'embedded-orchestrators') {
      const address = await app.open('/x/behaviour/embedded-orchestrators/address')
      result.push(address.component, address.state)
    }
    if (id === 'close-with-result' || id === 'route-scopes') {
      await page.run(id === 'close-with-result' ? 'addContact' : 'next')
      result.push(page.component, page.state)
    }
    if (id === 'return-state' || id === 'fluent-handlers') {
      await page.run(id === 'return-state' ? 'arrival' : 'five')
      result.push(page.state)
    }
    if (id === 'hero-search') await page.listing().search('monet')
    if (row) result.push(page.listing().rows.map(r => r.values))
    if (id === 'autosave' || id === 'branching') {
      await page.run(id === 'autosave' ? 'save' : 'next')
      result.push(page.state)
    }
    if (['dialogs', 'drawers'].includes(id)) {
      await page.button(id === 'dialogs' ? 'Publish' : 'Bottom drawer').press()
      result.push(page.component, page.state)
    }
    if (['dialog', 'drawer', 'state'].includes(id)) {
      await page.button(id === 'state' ? 'Arrive' : 'Show details').press()
      result.push(page.component, page.state)
    }
  }
  writeFileSync(local(id + '.json'), JSON.stringify(result))
}
for (const file of tests) {
  await (await import(file)).check()
  console.log('PASS', file)
}
