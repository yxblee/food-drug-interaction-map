import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { openPanelHelps } from './helps.ts'
import { ONE_MEDICATION_WITH_PAIRINGS, addMeds } from './meds-lists.ts'
import { waitForRouteHandlersAtTeardown } from './route-teardown.ts'

// #389: each warning row's details say when its Interaction was last reviewed.
waitForRouteHandlersAtTeardown()

const ID = 'grapefruit-relatives--simvastatin'

// A fixed date (or none) for every row, so the expected words don't move with the Dataset.
const setReviewed = (page: Page, reviewedAt: string | null) =>
  page.route('**/api/node/**', async (route) => {
    const res = await route.fetch()
    const body = await res.json()
    for (const row of body.interactions) {
      if (reviewedAt) row.interaction.reviewed_at = reviewedAt
      else delete row.interaction.reviewed_at
    }
    await route.fulfill({ response: res, json: body })
  })

async function addSimvastatin(page: Page) {
  await page.goto('./?tab=meds')
  const input = page.getByLabel('Add a medication')
  await input.fill('simvastatin')
  await input.press('Enter')
}

const views: Record<string, (page: Page) => Promise<Locator>> = {
  'My meds': async (page) => {
    await addSimvastatin(page)
    return page.locator(`section[aria-labelledby^="sev-"] li[id="ixn-${ID}"]`)
  },
  'Can I have…?': async (page) => {
    await addSimvastatin(page)
    const input = page.getByLabel('Can I have…?')
    await input.fill('grapefruit')
    await input.press('Enter')
    return page.getByRole('region', { name: 'Check a food' }).locator(`li[id="ixn-${ID}"]`)
  },
  Explore: async (page) => {
    await page.goto(`./?node=food%3Agrapefruit-relatives&interaction=${ID}&view=2d`)
    const row = page.getByRole('complementary').locator(`li[id="ixn-${ID}"]`)
    // The deep link opens the details itself (SidePanel); a click racing it would close them (#396).
    await expect(row.locator('details.irow__more')).toHaveAttribute('open', '')
    return row
  },
}

async function openDetails(row: Locator) {
  const more = row.locator('details.irow__more')
  if ((await more.getAttribute('open')) === null) await more.locator('> summary').click()
  return more
}

for (const [view, open] of Object.entries(views)) {
  test(`${view}: a row's details say when it was reviewed`, async ({ page }) => {
    await setReviewed(page, '2026-03-05')
    const more = await openDetails(await open(page))
    await expect(more.getByText('Reviewed on March 5, 2026', { exact: true })).toBeVisible()
    await expect(more.locator('time')).toHaveAttribute('datetime', '2026-03-05')
    const axe = await new AxeBuilder({ page }).include('details.irow__more').analyze()
    expect(axe.violations).toEqual([])
  })

  test(`${view}: a row with no review date shows none`, async ({ page }) => {
    await setReviewed(page, null)
    const more = await openDetails(await open(page))
    await expect(more.getByText('Sources', { exact: true })).toBeVisible()
    await expect(more.getByText(/Reviewed/)).toHaveCount(0)
  })
}

test('the date is printed', async ({ page }) => {
  await setReviewed(page, '2026-03-05')
  const row = await views['My meds'](page)
  await expect(row.locator('.irow__summary')).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await page.emulateMedia({ media: 'print' })
  await expect(row.getByText('Reviewed on March 5, 2026')).toBeVisible()
})

test('the date reflows at 320px and shows in forced colours', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.emulateMedia({ forcedColors: 'active' })
  await setReviewed(page, '2026-09-30')
  const more = await openDetails(await views['My meds'](page))
  await expect(more.getByText('Reviewed on September 30, 2026')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

// #401: Helpful pairing rows say it the same way.
const setPairingReviewed = (page: Page, reviewedAt: string | null) =>
  page.route('**/api/node/**', async (route) => {
    const res = await route.fetch()
    const body = await res.json()
    for (const row of body.pairings) {
      if (reviewedAt) row.pairing.reviewed_at = reviewedAt
      else delete row.pairing.reviewed_at
    }
    await route.fulfill({ response: res, json: body })
  })

async function firstPairingDetails(page: Page) {
  const { section } = await openPanelHelps(page)
  const more = section.locator('li.irow--pairing details.irow__more').first()
  await more.locator('> summary').click()
  return more
}

test('Helpful pairing: its details say when it was reviewed', async ({ page }) => {
  await setPairingReviewed(page, '2026-03-05')
  const more = await firstPairingDetails(page)
  await expect(more.getByText('Reviewed on March 5, 2026', { exact: true })).toBeVisible()
  await expect(more.locator('time')).toHaveAttribute('datetime', '2026-03-05')
  await expect(more.getByText('2026-03-05')).toHaveCount(0)
})

test('Helpful pairing: no review date shows none', async ({ page }) => {
  await setPairingReviewed(page, null)
  const more = await firstPairingDetails(page)
  await expect(more.locator('> summary')).toBeVisible()
  await expect(more.getByText(/Reviewed/)).toHaveCount(0)
})

// #412: My meds and "Can I have…?" read Helpful pairings from graph.json, not the node payload.
const setGraphPairingReviewed = (page: Page, reviewedAt: string) =>
  page.route('**/api/graph.json', async (route) => {
    const res = await route.fetch()
    const body = await res.json()
    for (const p of body.pairings) p.reviewed_at = reviewedAt
    await route.fulfill({ response: res, json: body })
  })

test('My meds: a Helpful pairing says when it was reviewed', async ({ page }) => {
  await setGraphPairingReviewed(page, '2026-03-05')
  await addMeds(page, ONE_MEDICATION_WITH_PAIRINGS)
  const row = page.locator('section.meds__helps li.irow--pairing').first()
  await expect(row).toBeVisible()
  const more = await openDetails(row)
  await expect(more.getByText('Reviewed on March 5, 2026', { exact: true })).toBeVisible()
  await expect(more.locator('time')).toHaveAttribute('datetime', '2026-03-05')
  await expect(page.getByText('2026-03-05')).toHaveCount(0)
})

test('Can I have…?: a Helpful pairing says when it was reviewed', async ({ page }) => {
  await setGraphPairingReviewed(page, '2026-03-05')
  await addMeds(page, ONE_MEDICATION_WITH_PAIRINGS)
  const food = page.getByLabel('Can I have…?')
  await food.fill('a meal')
  await food.press('Enter')
  const row = page
    .getByRole('region', { name: 'Check a food' })
    .locator('li.irow--pairing', { hasText: 'Metformin' })
  await expect(row).toBeVisible()
  const more = await openDetails(row)
  await expect(more.getByText('Reviewed on March 5, 2026', { exact: true })).toBeVisible()
  await expect(more.locator('time')).toHaveAttribute('datetime', '2026-03-05')
  await expect(page.getByText('2026-03-05')).toHaveCount(0)
})
