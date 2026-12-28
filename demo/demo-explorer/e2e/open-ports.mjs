// The probe runs this module beside the freshly compiled SDK in a temporary directory.
import { readFileSync, writeFileSync } from 'node:fs'
import { MateuTest } from '@mateu-io/server/testing'

const local = name => new URL(name, import.meta.url)
const { pages, tests } = JSON.parse(readFileSync(local('cases.json')))
for (const [id, file, route] of pages) {
  const app = MateuTest.start(Object.values(await import(file)))
  const result = []
  if (id === 'app-shell') {
    result.push(await app.exchange({ route, consumedRoute: '' }))
  } else {
    const page = await app.open(route)
    result.push(page.component, page.state)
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
