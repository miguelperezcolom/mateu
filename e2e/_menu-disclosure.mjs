/**
 * "A menu entry that opens a submenu says so" (rule NAV-09), for the React renderers' conformance
 * probes: in the SUT's MENU_ON_TOP app (/shell) the group (Reports) and the card group (Quick) draw
 * an arrow and carry aria-haspopup; a page entry (Probe) has neither.
 */
export async function menuDisclosure(browser, base) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errs = []
  await page.goto(base + '/shell')
  const nav = page.getByRole('navigation')
  for (const [label, opens] of [['Reports', true], ['Quick', true], ['Probe', false]]) {
    const text = nav.getByText(label, { exact: true }).first()
    await text.waitFor({ timeout: 15000 }).catch(() => {})
    if (!(await text.count())) { errs.push(`${label}: not in the menu`); continue }
    const entry = await text.evaluate((el) => {
      const control = el.closest('button, a, [role="tab"]')
      return control && { popup: control.getAttribute('aria-haspopup'), arrow: !!control.querySelector('svg, ui5-icon, [ui5-icon]') }
    })
    if (!entry) errs.push(`${label}: no control around it`)
    else if (!!entry.popup !== opens || entry.arrow !== opens) errs.push(`${label}: ${JSON.stringify(entry)}, expected ${opens ? 'both' : 'neither'}`)
  }
  await page.close()
  return { name: 'top menu: an entry that opens a submenu says so', level: 'menu', ok: errs.length === 0, unsupported: [], blank: false, errs }
}
