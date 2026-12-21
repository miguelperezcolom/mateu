import { test, expect, Page } from '@playwright/test'

/**
 * Details of a record page that only a real browser can show, on Vaadin: the contrast of a banner
 * in the dark theme, a cell and a key figure in the UI's locale, what the declining answer of a
 * question says, a field inside its column, and what a pressed button says.
 * Fixtures: e2e/sut/modules/sample1/.../pages/{RecordPolish,DeparturesPolish}.java.
 */
const open = async (page: Page, route: string, text: string) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(route)
  await expect(page.getByText(text).first()).toBeVisible({ timeout: 20000 })
}

for (const theme of ['light', 'dark'] as const) {
  test(`a warning can be read in the ${theme} theme, and belongs to it`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme })
    await open(page, '/polish/record', 'Travel documents missing')
    await page.evaluate((t) => document.documentElement.setAttribute('theme', t), theme)
    const { contrast, surface } = await page.getByText('Travel documents missing').first().evaluate((text) => {
      // painted, not computed: a translucent tint only has a colour over what is behind it
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const pen = canvas.getContext('2d', { willReadFrequently: true })!
      const behind: string[] = []
      for (let node: Node | null = text; node; node = node.parentNode ?? (node as ShadowRoot).host ?? null) {
        if (!(node instanceof Element)) continue
        const style = getComputedStyle(node)
        const tint = /linear-gradient\((rgba?\([^)]*\)|color\([^)]*\)|oklch\([^)]*\))/.exec(style.backgroundImage)
        if (tint) behind.unshift(tint[1])
        behind.unshift(style.backgroundColor)
      }
      const read = () => Array.from(pen.getImageData(0, 0, 1, 1).data).slice(0, 3)
      const paint = (colour: string) => { pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1) }
      paint('#fff')
      behind.forEach(paint)
      const back = read()
      paint(getComputedStyle(text).color)
      const front = read()
      const light = (rgb: number[]) => rgb
        .map((v) => v / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
      const [a, b] = [light(back), light(front)].sort((x, y) => y - x)
      return { contrast: (a + 0.05) / (b + 0.05), surface: light(back) }
    })
    expect(contrast).toBeGreaterThan(4.5)
    // a pale panel can be read too, and is the only light on a dark page
    if (theme === 'dark') expect(surface).toBeLessThan(0.2)
    else expect(surface).toBeGreaterThan(0.7)
  })
}

test('a date and an amount of the header read in the UI\'s locale', async ({ page }) => {
  await open(page, '/polish/record', 'Travel documents missing')
  await expect(page.locator('.header-fact-value')).toHaveText(['5/3/2027', '€1,552.00'])
})

test('a question about cancelling is turned down with Go back', async ({ page }) => {
  await open(page, '/polish/record', 'Travel documents missing')
  await page.getByRole('button', { name: 'Cancel booking' }).click()
  await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0)
})

test('a date with its time stays in its column', async ({ page }) => {
  await open(page, '/polish/record', 'Travel documents missing')
  for (const width of [1440, 1100]) {
    await page.setViewportSize({ width, height: 900 })
    const time = (await page.locator('vaadin-date-time-picker vaadin-time-picker').boundingBox())!
    const next = (await page.locator('vaadin-text-field').first().boundingBox())!
    const below = next.y >= time.y + time.height
    expect(below || time.x + time.width <= next.x).toBe(true)
  }
})

test('the editor of a new row asks for its id', async ({ page }) => {
  await open(page, '/polish/record', 'Travel documents missing')
  await page.getByRole('button', { name: 'Add row' }).click()
  await expect(page.getByRole('textbox', { name: 'Id' })).toBeVisible()
})

test('the column that opens a record writes its date like the others', async ({ page }) => {
  await open(page, '/polish/departures', 'Lisbon')
  await expect(page.getByText('5/3/2027', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('2027-05-03')).toHaveCount(0)
})

test('a button of the listing and one of the record say what they are doing', async ({ page }) => {
  await open(page, '/polish/departures', 'Lisbon')
  await page.getByRole('button', { name: 'Confirm all' }).click()
  await expect(page.locator('.mateu-busy-label')).toHaveText('Confirming…')

  await open(page, '/polish/departures/D-1', 'Lisbon')
  await page.getByRole('button', { name: 'Resend' }).click()
  // it runs at once: only a button that says so asks first
  await expect(page.locator('.mateu-busy-label')).toHaveText('Sending…')
})

test('a record\'s button asks first when it says so', async ({ page }) => {
  await open(page, '/polish/departures/D-1', 'Lisbon')
  await page.getByRole('button', { name: 'Call off' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
})

test('the column chooser of a list in a tab is drawn whole', async ({ page }) => {
  await open(page, '/polish/trips/T-1', 'Lisbon')
  const { button, list } = await page.locator('mateu-column-chooser').first().evaluate((chooser) => ({
    button: chooser.shadowRoot!.querySelector('button')!.getBoundingClientRect().right,
    list: chooser.getBoundingClientRect().right,
  }))
  expect(button).toBeLessThanOrEqual(list + 0.5)
})

test('a list in a tab opens its form and its records inside the tab', async ({ page }) => {
  await open(page, '/polish/trips/T-1', 'Lisbon')
  const title = page.getByRole('heading', { name: 'Trip', exact: true })
  for (const [press, leave] of [
    [page.getByRole('button', { name: 'New', exact: true }), 'Cancel'],
    [page.getByText('5/3/2027', { exact: true }).first(), 'Back to list'],
  ] as const) {
    await press.click()
    await expect(page.getByRole('button', { name: leave, exact: true })).toBeVisible()
    // the page is drawn once, and is still the one in the address
    await expect(title).toHaveCount(1)
    expect(new URL(page.url()).pathname).toMatch(/^\/polish\/trips\/T-1(\/departures)?$/)
    await page.getByRole('button', { name: leave, exact: true }).click()
    await expect(page.getByText('Oslo').first()).toBeVisible()
  }
})
