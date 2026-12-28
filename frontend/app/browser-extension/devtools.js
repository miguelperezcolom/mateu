// Runs from the moment the developer tools open, before anybody looks at the Mateu tab: that is when the
// recording starts. The panel only shows what is here.
import { Recorder } from './recorder.js'

const recorder = new Recorder(chrome)
recorder.start()

chrome.devtools.panels.create('Mateu', 'icons/16.png', 'panel/panel.html', (panel) => {
  let shown
  panel.onShown.addListener((win) => {
    shown = win
    win.mateuRecorder = recorder
    win.dispatchEvent(new win.Event('mateu-shown'))
  })
  panel.onHidden.addListener(() => shown?.dispatchEvent(new shown.Event('mateu-hidden')))
})
