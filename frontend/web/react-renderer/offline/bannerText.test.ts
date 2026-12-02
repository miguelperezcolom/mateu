import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connectivityShown, offlineBannerText, setOfflineBannerText, subscribeOfflineBannerText } from './bannerText.ts'

test('the offline line replaces the strip\'s words, and gives them back', () => {
  const heard: (string | null)[] = []
  const off = subscribeOfflineBannerText((t) => heard.push(t))
  assert.equal(offlineBannerText(), null)
  setOfflineBannerText('Offline — data from 2 h ago')
  setOfflineBannerText('Offline — data from 2 h ago') // the same words: nobody is told twice
  setOfflineBannerText(null)
  off()
  setOfflineBannerText('after')
  assert.deepEqual(heard, ['Offline — data from 2 h ago', null])
  assert.equal(offlineBannerText(), 'after')
  setOfflineBannerText(null)
})

test('with no connection, an app that works offline shows nothing until it has its words (or the grace is over)', () => {
  // an app with no offline data: the plain strip at once
  assert.equal(connectivityShown(false, false, null, false), 'offline')
  // an app this browser knows works offline, still loading its offline line: nothing (no flash of "No connection")
  assert.equal(connectivityShown(false, false, null, true), null)
  // its words arrived
  assert.equal(connectivityShown(false, false, 'Offline — data from 2 h ago', true), 'offline')
  // back online
  assert.equal(connectivityShown(true, true, null, false), 'restored')
  assert.equal(connectivityShown(true, false, null, false), null)
})
