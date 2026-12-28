import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HIDDEN, isSecretName, passwordFieldsOf, redact, redactText } from '../core/redact.js'
import { readRequest } from '../core/requests.js'

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVP-mB92K27uhbUJU1p1r'

test('knows the names of credentials, however they are written', () => {
  for (const name of ['password', 'userPassword', 'new_password', 'accessToken', 'access_token', 'X-Api-Key', 'apiKey', 'Authorization', 'Set-Cookie',
    'clientSecret', 'sessionId', 'JSESSIONID', 'otp', 'cardPin', 'contraseña', 'refreshtoken', 'X-Mateu-Step-Up', '_seal']) assert.equal(isSecretName(name), true, name)
  for (const name of ['pinned', 'compass', 'author', 'key', 'id', 'keyboard', 'sidebar', 'passenger', 'customer', 'tokenizer'.slice(0, 2), '', null]) assert.equal(isSecretName(name), false, String(name))
})

test('hides values by name at any depth and keeps the rest', () => {
  const out = redact({ user: 'ana', deep: [{ accessToken: 'abc', n: 1 }], credentials: { a: 'x' }, password: null, passwordRequired: true })
  assert.deepEqual(out, { user: 'ana', deep: [{ accessToken: HIDDEN, n: 1 }], credentials: HIDDEN, password: null, passwordRequired: true })
})

test('hides the value of a {name, value} pair whose name is a credential', () => {
  assert.deepEqual(redact([{ key: 'Authorization', value: 'abc' }, { key: 'Accept', value: 'json' }]), [{ key: 'Authorization', value: HIDDEN }, { key: 'Accept', value: 'json' }])
})

test('hides credentials inside texts', () => {
  assert.doesNotMatch(redactText(`go ${JWT} on`), /eyJ/)
  assert.equal(redactText('Bearer abcdefghij123'), `Bearer ${HIDDEN}`)
  assert.equal(redactText('/x?access_token=abc&page=2'), `/x?access_token=${HIDDEN}&page=2`)
  assert.equal(redactText('https://ana:pass@host/x'), `https://${HIDDEN}@host/x`)
  assert.equal(redactText('The basic price of a token'), 'The basic price of a token')
})

test('a password field is a secret whatever it is called', () => {
  const form = { type: 'ClientSide', id: 'word', metadata: { type: 'FormField', fieldId: 'word', stereotype: 'password' } }
  assert.deepEqual([...passwordFieldsOf({ children: [form] })], ['word'])
  assert.equal(redact({ word: 'hunter2' }, new Set(['word'])).word, HIDDEN)
})

test('what an answer declares as a password is hidden in the requests that follow, and in itself', () => {
  const secrets = new Set()
  const entry = (sent) => ({ startedDateTime: '2026-12-28T10:00:00Z', time: 1, request: { url: 'https://a.com/mateu/v3/sync/x', method: 'POST', postData: { text: JSON.stringify(sent) } }, response: { status: 200, content: {} } })
  const answer = { fragments: [{ state: { word: 'hunter2' }, component: { metadata: { fieldId: 'word', stereotype: 'password' } } }] }
  assert.doesNotMatch(JSON.stringify(readRequest(entry({}), JSON.stringify(answer), secrets)), /hunter2/)
  assert.doesNotMatch(JSON.stringify(readRequest(entry({ componentState: { word: 'hunter3' } }), '{}', secrets)), /hunter3/)
})

test('what is typed to confirm who the user is (step-up) is hidden', () => {
  const entry = { startedDateTime: '', time: 1, request: { url: 'https://a.com/mateu/v3/sync/x', method: 'POST', postData: { text: JSON.stringify({ actionId: '_step-up-verify', parameters: { challenge: 'c1', response: '123456' } }) } }, response: { status: 200, content: {} } }
  assert.doesNotMatch(JSON.stringify(readRequest(entry, '{}')), /123456/)
})

test('a key called __proto__ does no harm', () => {
  const out = redact(JSON.parse('{"__proto__": {"polluted": 1}, "a": 1}'))
  assert.equal({}.polluted, undefined)
  assert.equal(Object.getPrototypeOf(out), Object.prototype)
  assert.deepEqual(Object.keys(out), ['__proto__', 'a'])
})
