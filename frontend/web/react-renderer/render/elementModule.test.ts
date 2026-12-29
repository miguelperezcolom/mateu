import { test } from 'node:test'
import assert from 'node:assert/strict'
import { elementModuleUrl } from './elementModule.ts'

const remote = { baseUrl: 'https://remote.example/inventory', isRoot: false }

test('a remote screen imports its element from the remote, not from the page', () => {
  assert.equal(elementModuleUrl('/inventory-assets/remote-badge.js', remote), 'https://remote.example/inventory-assets/remote-badge.js')
})

test('the app\'s own screens, absolute urls and an app on the same server stay as they are', () => {
  assert.equal(elementModuleUrl('/graph.js', { baseUrl: 'https://app.example', isRoot: true }), '/graph.js')
  assert.equal(elementModuleUrl('/graph.js', { baseUrl: '/apps/rooms', isRoot: false }), '/graph.js')
  assert.equal(elementModuleUrl('https://cdn.example/x.js', remote), 'https://cdn.example/x.js')
  assert.equal(elementModuleUrl('//cdn.example/x.js', remote), '//cdn.example/x.js')
})
