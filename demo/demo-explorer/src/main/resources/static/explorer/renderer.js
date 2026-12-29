// A native control keeps the picker usable even when a renderer fails to boot.
(() => {
  if (window !== window.top) return
  const script = document.currentScript
  const base = new URL(script.src).pathname.split('/explorer/renderer.js')[0]
  const current = script.dataset.renderer
  const picker = document.createElement('select')
  picker.setAttribute('aria-label', 'Renderer')
  picker.title = 'Switch renderer and reload this page'
  const choices = {
    default: 'Default renderer', 'vaadin-lit': 'Vaadin', 'vaadin-aura': 'Vaadin Aura',
    primer: 'Primer', ui5: 'UI5', slds: 'SLDS', redwood: 'Redwood'
  }
  for (const [value, name] of Object.entries(choices)) {
    picker.add(new Option(name, value, false, value === current))
  }
  picker.style.cssText = 'max-width:42vw;padding:6px 9px;border:1px solid #8794a8;border-radius:8px;background:Canvas;color:CanvasText;font:500 13px system-ui;box-shadow:0 2px 6px #0002'
  picker.addEventListener('change', () => {
    const url = new URL(location.href)
    url.searchParams.set('renderer', picker.value)
    location.assign(url)
  })
  document.cookie = 'explorerRenderer=' + current + '; Path=' + base + '/; SameSite=Lax'
  const bar = document.createElement('div')
  bar.style.cssText = 'position:fixed;bottom:10px;right:12px;z-index:10000;display:flex;align-items:center;gap:6px'
  const inGallery = location.pathname.startsWith(base + '/gallery')
  const link = document.createElement('a')
  link.textContent = inGallery ? 'Explorer' : 'Gallery'
  link.href = base + (inGallery ? '/home' : '/gallery/overview')
  link.style.cssText = picker.style.cssText
  bar.append(link)
  if (inGallery) {
    const button = document.createElement('button')
    button.textContent = 'View code'
    button.style.cssText = picker.style.cssText
    button.onclick = async () => {
      const { showCode } = await import(base + '/explorer/gallery.js')
      await showCode(base)
    }
    bar.append(button)
  }
  bar.append(picker)
  document.body.append(bar)
  // room at the foot of the page, so the last thing in it (a listing's pager) can be read above the bar
  document.body.style.paddingBottom = '56px'
})()
