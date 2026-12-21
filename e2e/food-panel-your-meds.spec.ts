import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { addMeds } from './meds-lists.ts'

// #439: an Explore Food panel marks, in text, the Interaction rows that affect a Medication on the
// person's list. The same-Drug precedence (Direct over Inherited) is covered by
// apps/web/src/explore/yourMeds.test.ts: the real data has no Food whose own row and Food group row
// name the same Drug.

const panel = (page: Page) => page.getByRole('complementary')
const rows = (page: Page) => panel(page).locator('li.irow')
const marked = (page: Page) => rows(page).filter({ hasText: 'On your list' })

async function openFood(page: Page, food: string, meds: string[]) {
  if (meds.length) await addMeds(page, meds)
  await page.goto(`./?view=2d&node=food:${food}`)
  await expect(panel(page).getByRole('heading', { level: 2 })).not.toHaveText('…')
  await expect(rows(page).first()).toBeAttached()
}

test('a Drug on the list marks its row and no other, while the row is collapsed', async ({
  page,
}) => {
  await openFood(page, 'grapefruit', ['simvastatin'])
  await expect(marked(page)).toHaveCount(1)
  const row = marked(page)
  await expect(row.getByRole('heading', { level: 4 })).toContainText('Simvastatin')
  // Closed: the summary shows the mark and names it, so it is seen and heard without opening.
  await expect(row.locator('details').first()).not.toHaveAttribute('open', '')
  await expect(row.locator('summary').first()).toContainText('On your list')
  await expect(row.locator('summary').first()).toBeVisible()
  await expect(row.getByRole('heading', { level: 4 })).toHaveAccessibleName(
    /Simvastatin.*On your list/,
  )
})

test('a Drug class row names the listed member', async ({ page }) => {
  await openFood(page, 'coffee', ['alendronate'])
  await expect(marked(page)).toHaveCount(1)
  await expect(marked(page).getByRole('heading', { level: 4 })).toContainText('Bisphosphonates')
  await expect(marked(page).locator('summary').first()).toContainText('On your list: Alendronate')
})

test('an empty list leaves the panel as it was', async ({ page }) => {
  await openFood(page, 'grapefruit', [])
  await expect(marked(page)).toHaveCount(0)
  const shape = () =>
    panel(page).evaluate((el) => ({
      headings: [...el.querySelectorAll('h3, h4')].map((h) => h.textContent),
      text: el.textContent,
    }))
  const before = await shape()
  expect(before.text).not.toContain('On your list')
  // The mark adds text only: a list that names no grapefruit Drug changes nothing either.
  await addMeds(page, ['metformin'])
  await page.goto('./?view=2d&node=food:grapefruit')
  await expect(rows(page).first()).toBeAttached()
  expect(await shape()).toEqual(before)
})

test('with a list, Severity groups, order and counts are unchanged', async ({ page }) => {
  await openFood(page, 'grapefruit', [])
  const headings = () =>
    panel(page).evaluate((el) => [...el.querySelectorAll('h3, h4')].map((h) => h.textContent))
  const before = (await headings()).map((t) => t?.replace(/\s*On your list.*$/, ''))
  await openFood(page, 'grapefruit', ['simvastatin', 'lovastatin'])
  const after = (await headings()).map((t) => t?.replace(/\s*On your list.*$/, ''))
  expect(after).toEqual(before)
})

test('Drug and Mechanism panels do not mark rows', async ({ page }) => {
  await addMeds(page, ['simvastatin'])
  for (const node of ['drug:simvastatin', 'mechanism:cyp3a4-inhibition']) {
    await page.goto(`./?view=2d&node=${node}`)
    await expect(rows(page).first()).toBeAttached()
    await expect(marked(page)).toHaveCount(0)
  }
})

test('nothing about the list enters the URL or a request', async ({ page }) => {
  await addMeds(page, ['simvastatin'])
  const seen: string[] = []
  page.on('request', (r) => seen.push(`${r.url()} ${r.postData() ?? ''}`))
  await page.goto('./?view=2d&node=food:grapefruit')
  await expect(marked(page)).toHaveCount(1)
  expect(page.url()).toMatch(/\?view=2d&node=food:grapefruit$/)
  expect(seen.filter((s) => /simvastatin|meds/i.test(s.replace(/food:grapefruit/g, '')))).toEqual(
    [],
  )
})

test('the mark is not a Severity badge', async ({ page }) => {
  await openFood(page, 'grapefruit', ['simvastatin'])
  const mark = marked(page).locator('.irow__yours').first()
  await expect(mark).toBeVisible()
  await expect(mark.locator('.badge')).toHaveCount(0)
  await expect(mark).not.toHaveClass(/badge/)
})

test('reflows at 320 px with 32 px text, and keeps the mark', async ({ page, isMobile }) => {
  test.skip(isMobile, 'text size and window width are desktop settings')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Page.enable')
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 32 } })
  await page.setViewportSize({ width: 320, height: 640 })
  await openFood(page, 'coffee', ['alendronate'])
  // CI's fonts run wider than a laptop's: widen the text here so a long Drug class name shows it.
  await page.addStyleTag({ content: 'aside.panel * { letter-spacing: 0.08em !important }' })
  const mark = marked(page).locator('.irow__yours').first()
  await mark.scrollIntoViewIfNeeded()
  await expect(mark).toBeVisible()
  const overflow = await panel(page).evaluate((el) => {
    const edge = el.getBoundingClientRect().right
    return [...el.querySelectorAll('.irow__yours, .irow__head')]
      .filter(
        (n) => n.getBoundingClientRect().right > edge + 1 || n.scrollWidth > n.clientWidth + 1,
      )
      .map((n) => n.className)
  })
  expect(overflow).toEqual([])
})

test('forced colours keep the mark visible and in system colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await openFood(page, 'grapefruit', ['simvastatin'])
  const mark = marked(page).locator('.irow__yours').first()
  await expect(mark).toBeVisible()
  // Plain text in the name's colour, drawn by the system: no fill or border of its own.
  const [color, nameColor, bg, nameBg, border] = await mark.evaluate((el) => {
    const s = getComputedStyle(el)
    return [
      s.color,
      getComputedStyle(el.parentElement!).color,
      s.backgroundColor,
      getComputedStyle(el.parentElement!).backgroundColor,
      s.borderTopWidth,
    ]
  })
  expect(color).toBe(nameColor)
  expect(bg).toBe(nameBg)
  expect(border).toBe('0px')
})

for (const [name, setup] of [
  ['light', (p: Page) => p.emulateMedia({ colorScheme: 'light' })],
  ['dark', (p: Page) => p.emulateMedia({ colorScheme: 'dark' })],
  [
    'Color',
    async (p: Page) => {
      await p.emulateMedia({ colorScheme: 'light' })
      await p.getByRole('button', { name: 'Color', exact: true }).click()
    },
  ],
] as const) {
  test(`axe finds no violation on a marked panel in ${name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await addMeds(page, ['simvastatin', 'alendronate'])
    await page.goto('./?view=2d&node=food:grapefruit')
    await setup(page)
    await expect(marked(page)).toHaveCount(1)
    await panel(page)
      .locator('details')
      .evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)))
    await page.setViewportSize({ width: page.viewportSize()!.width, height: 20_000 })
    const { violations } = await new AxeBuilder({ page })
      .include('aside.panel')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`))).toEqual(
      [],
    )
  })
}
