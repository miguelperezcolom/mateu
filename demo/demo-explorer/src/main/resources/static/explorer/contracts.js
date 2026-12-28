// Display repository fixtures, never execute a stored request against a live server.
const $ = selector => document.querySelector(selector)
const names = { java: 'Java', cs: 'C#', ts: 'TypeScript', py: 'Python', rs: 'Rust' }
const choices = ['java', 'ts']
async function load(id) {
  const response = await fetch('contracts/' + id + '.json')
  if (!response.ok) throw Error('Cannot read ' + id)
  return response.json()
}
const cases = await load('index')
function active() {
  return cases.find(c => c.id === location.hash.slice(1)) || cases[0]
}
function filter() {
  const query = $('#filter').value.toLowerCase().trim()
  const scope = $('#scope').value
  const hits = cases.filter(({ id, description, sources }) =>
    (id + ' ' + description).toLowerCase().includes(query) &&
    (!scope || (scope === 'yaml' ? !sources.includes('java') :
      scope === 'single' ? sources.length === 1 && sources[0] === 'java' : sources.includes(scope))))
  $('#count').textContent = hits.length + ' of ' + cases.length + ' cases'
  $('nav').replaceChildren(...hits.map(({ id }) => {
    const link = document.createElement('a')
    link.href = '#' + id
    link.textContent = id
    if (active().id === id) link.setAttribute('aria-current', 'page')
    return link
  }))
}
async function render() {
  const { id, description, sources } = active()
  filter()
  $('nav [aria-current]')?.scrollIntoView({ block: 'nearest' })
  $('h1').textContent = id
  $('#summary').textContent = description
  $('#compare').replaceChildren()
  for (const key of ['request', 'expected']) $('#' + key).hidden = true
  const { tabs, request, expected } = await load(id)
  if (active().id !== id) return
  $('#note').textContent = (sources.includes('java')
    ? 'Test excerpts may depend on helpers in the source files.'
    : 'This case uses shared YAML.') + ' The response is a reference snapshot.'
  for (let i = 0; i < Math.min(2, sources.length); i++) {
    const panel = $('template').content.firstElementChild.cloneNode(true)
    const select = panel.querySelector('select')
    select.setAttribute('aria-label', 'Source ' + (i + 1))
    for (const key of sources) select.add(new Option(names[key] || key, key))
    select.value = sources.includes(choices[i]) ? choices[i] : sources[i]
    function show() {
      const fixture = tabs[select.value]
      panel.querySelector('p').textContent = fixture.path + ':' + fixture.line
      panel.querySelector('pre').textContent = fixture.text
    }
    select.onchange = () => { choices[i] = select.value; show() }
    show()
    $('#compare').append(panel)
  }
  for (const [key, data] of Object.entries({ request, expected })) {
    $('#' + key).hidden = !data
    $('#' + key + ' pre').textContent = JSON.stringify(data, null, 2)
  }
}
$('#filter').oninput = $('#scope').onchange = filter
window.onhashchange = render
await render()
