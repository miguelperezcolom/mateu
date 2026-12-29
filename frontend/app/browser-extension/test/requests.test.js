import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchesFilter, parseStream, readRequest, toCopy, wireOf } from '../core/requests.js'

const har = (url, { sent, answered, status = 200, mime = 'application/json', method = 'POST', headers = [] } = {}) => [{
  startedDateTime: '2026-12-28T10:00:00.000Z', time: 12.6,
  request: { url, method, headers, postData: sent === undefined ? undefined : { text: typeof sent === 'string' ? sent : JSON.stringify(sent) } },
  response: { status, headers, content: { mimeType: mime, size: 10 } },
}, answered === undefined ? undefined : typeof answered === 'string' ? answered : JSON.stringify(answered)]

test('recognises the requests of the wire, at the root and under a path', () => {
  assert.deepEqual(wireOf('https://a.com/mateu/v3/sync/_no_route'), { base: 'https://a.com', kind: 'sync', path: '', query: '' })
  assert.deepEqual(wireOf('https://a.com/back/office/mateu/v3/sse/orders/1?x=1'), { base: 'https://a.com/back/office', kind: 'sse', path: 'orders/1', query: 'x=1' })
  assert.equal(wireOf('http://localhost:8080/mateu/v3/upload').kind, 'upload')
})

test('leaves out what is not a request of the wire', () => {
  for (const url of ['https://a.com/assets/mateu-vaadin.js', 'https://a.com/mateu/v3/pwa/register.js', 'https://a.com/api/orders',
    'https://a.com/search?q=/mateu/v3/sync/x', 'chrome-extension://abc/mateu/v3/sync/x', 'not a url', undefined]) assert.equal(wireOf(url), null, url)
  assert.equal(readRequest(...har('https://a.com/mateu/v3/sync/x', { method: 'OPTIONS' })), null)
})

test('reads an action: route, action, status, duration, size in bytes', () => {
  const r = readRequest(...har('https://a.com/mateu/v3/sync/orders', { sent: { route: '/orders', actionId: 'save' }, answered: { fragments: [], title: 'ñ' } }))
  assert.deepEqual([r.route, r.action, r.isLoad, r.status, r.duration, r.size], ['/orders', 'save', false, 200, 12.6, 29])
  assert.equal(r.increments.length, 1)
})

test('a request without an action is a load, and takes its route from the url when it sends none', () => {
  const r = readRequest(...har('https://a.com/mateu/v3/sync/my%20orders', { sent: { route: '', actionId: '' }, answered: {} }))
  assert.equal(r.isLoad, true)
  assert.equal(r.route, '/my orders')
})

test('a stream gives one answer per event, and says what is not one', () => {
  const { events, rest } = parseStream('data:{"a":1}\n\ndata: {"a":2}\r\n\r\n: keep-alive\n\n{"message":"boom"}\n\ndata:{"cut')
  assert.deepEqual(events, [{ a: 1 }, { a: 2 }])
  assert.match(rest, /boom/)
  assert.match(rest, /cut/)
})

test('an answer that failed changes no view, and an unread one says so', () => {
  const failed = readRequest(...har('https://a.com/mateu/v3/sync/x', { sent: {}, answered: { fragments: [{}] }, status: 500 }))
  assert.deepEqual(failed.increments, [])
  const none = readRequest(...har('https://a.com/mateu/v3/sync/x', { sent: {}, status: 0 }))
  assert.match(none.answeredNote, /no answer/)
  const html = readRequest(...har('https://a.com/mateu/v3/sync/x', { sent: {}, answered: '<html>secret</html>', mime: 'text/html' }))
  assert.equal(html.answered, undefined)
  assert.match(html.answeredNote, /not JSON/)
})

test('a file sent is not kept', () => {
  const r = readRequest(...har('https://a.com/mateu/v3/upload', { sent: '--b\r\nContent-Disposition: form-data\r\n\r\npassport' }))
  assert.equal(JSON.stringify(r).includes('passport'), false)
  assert.match(r.sentNote, /not JSON/)
})

test('headers are never read', () => {
  const headers = [{ name: 'Authorization', value: 'Bearer abcdefghijkl' }, { name: 'X-Session-Id', value: 'sess-1' }]
  const r = readRequest(...har('https://a.com/mateu/v3/sync/x', { sent: {}, answered: {}, headers }))
  assert.doesNotMatch(JSON.stringify(r) + JSON.stringify(toCopy(r)), /abcdefghijkl|sess-1|Authorization/)
})

test('the filter needs every word, anywhere in the request', () => {
  const r = readRequest(...har('https://a.com/mateu/v3/sync/orders', { sent: { route: '/orders', actionId: 'save' }, answered: { text: 'Order 42 stored' } }))
  assert.equal(matchesFilter(r, ''), true)
  assert.equal(matchesFilter(r, 'SAVE 42'), true)
  assert.equal(matchesFilter(r, 'save 43'), false)
})
