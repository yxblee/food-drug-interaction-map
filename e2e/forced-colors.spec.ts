import { expect, test, type Locator, type Page } from '@playwright/test'
import { helpsHeading, helpsSection, openHelps, openPanelHelps } from './helps.ts'

// #251: forced colours (Windows High Contrast). Severity, selected state, the focus ring and the
// 2D map's nodes and edges stay visible and distinct, in system colours.

test.use({ contextOptions: { forcedColors: 'active', reducedMotion: 'reduce' } })

/** What a CSS system colour keyword resolves to in this page. */
const system = (page: Page, name: string) =>
  page.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.cssText = `forced-color-adjust: none; color: ${name}`
    const { color } = getComputedStyle(probe)
    probe.remove()
    return color
  }, name)

const css = (at: Locator, prop: string, pseudo?: string) =>
  at.evaluate((el, [prop, pseudo]) => getComputedStyle(el, pseudo).getPropertyValue(prop!), [
    prop,
    pseudo,
  ] as const)

async function expectHighlighted(page: Page, at: Locator) {
  await expect(at).toHaveCSS('background-color', await system(page, 'Highlight'))
  await expect(at).toHaveCSS('color', await system(page, 'HighlightText'))
}

async function openMap(page: Page, query: string) {
  await page.goto(`./${query}`)
  await expect(page.locator('svg.graph2d g.node').first()).toBeAttached({ timeout: 20_000 })
}

test('every Severity badge keeps its word and a border unlike the others', async ({ page }) => {
  await openMap(page, '?view=2d')
  await page.getByText('How to read the map').click()
  const badges = page.locator('.legend .badge')
  await expect(badges).toHaveText(['Avoid', 'Caution', 'Monitor', 'Minimal'])
  const borders = await badges.evaluateAll((all) =>
    all.map((el) => {
      const s = getComputedStyle(el)
      return `${s.borderTopStyle} ${s.borderTopWidth}`
    }),
  )
  expect(borders.filter((b) => b.startsWith('none') || b.endsWith(' 0px'))).toEqual([])
  // Colour is forced to one text colour, so the border itself has to differ.
  expect(new Set(borders).size).toBe(4)
  const text = await system(page, 'CanvasText')
  for (const badge of await badges.all()) await expect(badge).toHaveCSS('border-top-color', text)
})

test('the selected tab and pressed pills are filled with Highlight, hovered or not', async ({
  page,
}) => {
  await openMap(page, '?view=2d')
  const highlight = await system(page, 'Highlight')
  await expectHighlighted(page, page.getByRole('tab', { selected: true }))
  await expect(page.getByRole('tab', { selected: false })).not.toHaveCSS(
    'background-color',
    highlight,
  )
  // Phones have no 2D/3D toggle, so the Mechanisms pill stands for the pressed pills.
  const pill = page.getByRole('button', { name: 'Mechanisms' })
  await expect(pill).toHaveAttribute('aria-pressed', 'true')
  await pill.hover()
  await expectHighlighted(page, pill)
  await pill.click()
  await expect(pill).toHaveAttribute('aria-pressed', 'false')
  await expect(pill).not.toHaveCSS('background-color', highlight)
})

test('the tint toggle and the Severity toggles show which are on', async ({ page }) => {
  await openMap(page, '?view=2d&sev=avoid,caution')
  const group = page.getByRole('group', { name: 'Show Severities' })
  const on = group.getByRole('button', { name: 'Avoid' })
  const off = group.getByRole('button', { name: 'Monitor' })
  const text = await system(page, 'CanvasText')
  await expectHighlighted(page, on)
  await expect(on.locator('.sev-filter__dot')).toHaveCSS(
    'background-color',
    await system(page, 'HighlightText'),
  )
  await expect(off.locator('.sev-filter__dot')).toHaveCSS('border-top-color', text)
  // Hollow: a transparent fill.
  await expect(off.locator('.sev-filter__dot')).toHaveCSS('background-color', /^rgba\(.*, 0\)$/)

  // The tint toggle's box is filled only while it is on.
  const tint = page.locator('.app__palette')
  const wasOn = (await tint.getAttribute('aria-pressed')) === 'true'
  for (const isOn of [!wasOn, wasOn]) {
    await tint.click()
    await expect(tint).toHaveAttribute('aria-pressed', String(isOn))
    await expect
      .poll(async () => (await css(tint, 'background-color', '::before')) === text)
      .toBe(isOn)
  }
})

test('the highlighted search and medication options are filled with Highlight', async ({
  page,
}) => {
  await openMap(page, '?view=2d')
  const onFill = await system(page, 'HighlightText')
  // Quieter text inside an option must not keep its page colour on the Highlight fill.
  async function expectOption(option: Locator) {
    await expectHighlighted(page, option)
    await expect(option.locator('*').first()).toBeAttached()
    for (const part of await option.locator('*').all())
      await expect(part).toHaveCSS('color', onFill)
  }

  await page.getByRole('combobox').first().fill('grape')
  await page.keyboard.press('ArrowDown')
  await expectOption(page.locator('.search .combo__option[aria-selected="true"]'))

  await page.getByRole('tab', { name: 'My meds' }).click()
  await page.getByRole('combobox', { name: 'Add a medication' }).fill('simva')
  await page.keyboard.press('ArrowDown')
  await expectOption(page.locator('.combo__option[aria-selected="true"]'))
})

test('a focused control and the focused map node show a Highlight outline', async ({ page }) => {
  await openMap(page, '?view=2d')
  const highlight = await system(page, 'Highlight')
  await page.keyboard.press('Tab')
  const focused = page.locator(':focus-visible')
  await expect(focused).toHaveCSS('outline-style', 'solid')
  await expect(focused).toHaveCSS('outline-color', highlight)
  expect(parseFloat(await css(focused, 'outline-width'))).toBeGreaterThanOrEqual(2)

  await page.getByRole('application', { name: 'Map of foods, drugs and mechanisms' }).focus()
  await page.keyboard.press('ArrowRight')
  const ring = page.locator('svg.graph2d .focus-ring')
  await expect(ring).toHaveCSS('display', 'inline')
  await expect(ring).toHaveCSS('stroke', highlight)
  expect(parseFloat(await css(ring, 'stroke-width'))).toBeGreaterThanOrEqual(3)
})

test('2D map nodes and edges are drawn in system colours; selected and dimmed stand out', async ({
  page,
}) => {
  await openMap(page, '?view=2d&node=drug:simvastatin')
  const text = await system(page, 'CanvasText')
  const canvas = await system(page, 'Canvas')
  const highlight = await system(page, 'Highlight')
  const gray = await system(page, 'GrayText')
  const map = page.locator('svg.graph2d')

  const normal = map.locator('.node:not(.node--mechanism, .is-dim, .is-selected) .shape').first()
  await expect(normal).toHaveCSS('fill', text)
  await expect(normal).toHaveCSS('stroke', canvas)

  const selected = map.locator('.node.is-selected .shape')
  await expect(selected).toHaveCSS('fill', highlight)
  await expect(selected).toHaveCSS('stroke', text)

  const dim = map.locator('.node.is-dim').first()
  await expect(dim).toHaveCSS('opacity', '1')
  await expect(dim.locator('.shape')).toHaveCSS('fill', canvas)
  await expect(dim.locator('.shape')).toHaveCSS('stroke', gray)

  const link = map.locator('.link.is-focus').first()
  await expect(link).toHaveCSS('stroke', text)
  await expect(link).toHaveCSS('opacity', '1')
  const dimLink = map.locator('.link.is-dim').first()
  await expect(dimLink).toHaveCSS('stroke', gray)
  await expect(dimLink).toHaveCSS('opacity', '1')
  await expect(dimLink).toHaveCSS('stroke-dasharray', '1px, 4px')

  const label = map.locator('.label.is-selected')
  await expect(label).toHaveCSS('fill', text)
  await expect(label).toHaveCSS('stroke', canvas)
})

test('2D map edges tell the Severities apart without colour', async ({ page }) => {
  await openMap(page, '?view=2d')
  const text = await system(page, 'CanvasText')
  const looks: string[] = []
  for (const sev of ['avoid', 'caution', 'monitor', 'minimal']) {
    const link = page.locator(`svg.graph2d .link.sev-${sev}`).first()
    await expect(link).toHaveCSS('stroke', text)
    looks.push(`${await css(link, 'stroke-width')} ${await css(link, 'stroke-dasharray')}`)
  }
  expect(new Set(looks).size).toBe(4)
})

// The selected node is already filled with Highlight, so the ring needs a band on both sides.
test('the focus ring stands out on the selected node too', async ({ page }) => {
  await openMap(page, '?view=2d&node=drug:simvastatin')
  await page.getByRole('application', { name: 'Map of foods, drugs and mechanisms' }).focus()
  const map = page.locator('svg.graph2d')
  const shape = map.locator('.node.is-active.is-selected .shape')
  await expect(shape).toHaveCSS('stroke', await system(page, 'CanvasText'))
  await expect(shape).toHaveCSS('fill', await system(page, 'Highlight'))
  const ring = map.locator('.focus-ring')
  await expect(ring).toHaveCSS('stroke', await system(page, 'Highlight'))
  expect(parseFloat(await css(shape, 'stroke-width'))).toBeGreaterThanOrEqual(
    parseFloat(await css(ring, 'stroke-width')) + 4,
  )
})

test('hovered edges turn Highlight and keep their Severity width', async ({ page }) => {
  await openMap(page, '?view=2d')
  const widths = { avoid: '2.4px', caution: '2px', monitor: '1.6px', minimal: '1.2px' }
  await page.locator('svg.graph2d g.node[aria-label="Drug: Simvastatin"] .shape').hover()
  const hovered = page.locator('svg.graph2d .link.is-hover')
  await expect(hovered.first()).toBeAttached()
  const highlight = await system(page, 'Highlight')
  let graded = 0
  for (const link of await hovered.all()) {
    await expect(link).toHaveCSS('stroke', highlight)
    const sev = /sev-(\w+)/.exec((await link.getAttribute('class'))!)?.[1]
    if (!sev) continue
    graded++
    await expect(link).toHaveCSS('stroke-width', widths[sev as keyof typeof widths])
  }
  expect(graded).toBeGreaterThan(0)
})

// "Helps to take with" (#312, #316): on My meds and under "Can I have…?" (a meal, metformin listed).
for (const [where, withMeal] of [
  ['My meds', false],
  ['Can I have a meal?', true],
] as const) {
  test(`${where}: Helps to take with keeps its heading, rows, Source links and focus ring`, async ({
    page,
  }) => {
    await openHelps(page, withMeal)
    const title = helpsHeading(page, withMeal)
    const section = helpsSection(page, withMeal)
    const row = section.locator('li.irow--pairing').first()
    await expect(row).toBeVisible()
    await row.locator('summary').click()
    const link = row.getByRole('link').first()
    await expect(link).toBeVisible()

    const text = await system(page, 'CanvasText')
    await expect(title).toHaveCSS('color', text)
    await expect(row.locator('.irow__advice')).toHaveCSS('color', text)
    await expect(section.locator('.pairing-meaning')).toBeVisible()
    // Rows are told apart by their rule; forced colours must keep it visible, in the text colour.
    const rows = section.locator('li.irow--pairing')
    expect(await rows.count()).toBeGreaterThan(0)
    for (const each of await rows.all()) {
      await expect(each).toHaveCSS('border-top-style', 'solid')
      await expect(each).toHaveCSS('border-top-width', '1px')
      await expect(each).toHaveCSS('border-top-color', text)
    }
    await expect(link).toHaveCSS('color', await system(page, 'LinkText'))
    await expect(link.locator('.irow__cite-title')).toHaveCSS('text-decoration-line', 'underline')

    // A real Tab from the open row's Sources summary lands on the first Source link.
    await row.locator('summary').focus()
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await expect(link).toHaveCSS('outline-style', 'solid')
    await expect(link).toHaveCSS('outline-color', await system(page, 'Highlight'))
    expect(parseFloat(await css(link, 'outline-width'))).toBeGreaterThanOrEqual(2)
  })
}

test('Explore side panel: Helpful pairing rows keep their rule and Source links', async ({
  page,
}) => {
  const { section } = await openPanelHelps(page)
  const text = await system(page, 'CanvasText')
  const rows = section.locator('li.irow--pairing')
  expect(await rows.count()).toBeGreaterThan(0)
  for (const each of await rows.all()) {
    await expect(each).toHaveCSS('border-top-style', 'solid')
    await expect(each).toHaveCSS('border-top-width', '1px')
    await expect(each).toHaveCSS('border-top-color', text)
  }
  const row = rows.first()
  await row.locator('summary').click()
  const link = row.getByRole('link').first()
  await expect(link).toBeVisible()
  await expect(link).toHaveCSS('color', await system(page, 'LinkText'))
})

test.describe('without forced colours', () => {
  test.use({ contextOptions: { forcedColors: 'none', reducedMotion: 'reduce' } })

  test('badges, map edges and the selected tab render as before', async ({ page }) => {
    await openMap(page, '?view=2d')
    await page.getByText('How to read the map').click()
    await expect(page.locator('.legend .badge')).toHaveCount(4)
    for (const badge of await page.locator('.legend .badge').all()) {
      await expect(badge).toHaveCSS('border-top-width', '1px')
      await expect(badge).toHaveCSS('border-top-style', 'solid')
    }
    for (const sev of ['avoid', 'caution', 'monitor'])
      await expect(page.locator(`svg.graph2d .link.sev-${sev}`).first()).toHaveCSS(
        'stroke-width',
        '1.25px',
      )
    await expect(page.getByRole('tab', { selected: true })).toHaveCSS('forced-color-adjust', 'auto')
  })
})
