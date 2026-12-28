// Read the current route at click time because gallery navigation stays in the same document.
export async function showCode(base) {
  const id = location.pathname.slice(base.length).split('/')[2] || 'overview'
  const dialog = document.createElement('dialog')
  dialog.style.cssText = 'width:min(90vw,70rem);border:1px solid #8794a8;border-radius:12px;color:CanvasText;background:Canvas'
  dialog.setAttribute('aria-label', 'Gallery source')
  const close = document.createElement('button')
  close.textContent = 'Close'
  close.style.float = 'right'
  close.onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  const heading = document.createElement('h2')
  heading.textContent = 'Loading source…'
  dialog.append(close, heading)
  document.body.append(dialog)
  dialog.showModal()
  try {
    if (!/^[a-z0-9-]+$/.test(id)) throw Error()
    const response = await fetch(base + '/explorer/gallery/' + id + '.json')
    if (!response.ok) throw Error()
    const { title, path, tabs } = await response.json()
    heading.textContent = title
    const note = document.createElement('p')
    note.textContent = path + ' · The five tests open this shared layout and check its title. Run them from demo/demo-explorer.'
    const picker = document.createElement('select')
    picker.setAttribute('aria-label', 'Source language')
    for (const name of Object.keys(tabs)) picker.add(new Option(name, name))
    const code = document.createElement('pre')
    code.tabIndex = 0
    code.style.cssText = 'overflow:auto;max-height:58vh;padding:1rem;background:#8794a814;line-height:1.55'
    picker.onchange = () => { code.textContent = tabs[picker.value] }
    picker.onchange()
    dialog.append(note, picker, code)
  } catch {
    heading.textContent = 'Source unavailable for this route'
  }
}
