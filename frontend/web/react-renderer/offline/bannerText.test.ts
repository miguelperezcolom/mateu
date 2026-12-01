import { test } from 'node:test'
import assert from 'node:assert/strict'
import { offlineBannerText, setOfflineBannerText, subscribeOfflineBannerText } from './bannerText.ts'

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
