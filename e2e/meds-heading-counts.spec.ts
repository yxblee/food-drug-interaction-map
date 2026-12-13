import { expect, test, type Page } from '@playwright/test'
import { OVER_COLLAPSE_THRESHOLD, AT_OR_UNDER_COLLAPSE_THRESHOLD } from './meds-lists.ts'
import { waitForRouteHandlersAtTeardown } from './route-teardown.ts'

waitForRouteHandlersAtTeardown()

async function addMeds(page: Page, meds: string[]) {
  await page.goto('./?tab=meds')
  const input = page.getByLabel('Add a medication')
  for (const m of meds) {
    await input.fill(m)
    await input.press('Enter')
  }
}

// Each Severity heading reads "<Word> (n)" with n the rows under it.
async function headingsVsRows(page: Page) {
  return page.locator('.meds__sev:has(h3[id^="sev-"])').evaluateAll((secs) =>
    secs.map((s) => ({
      heading: s.querySelector('h3')!.textContent!.replace(/\s+/g, ' ').trim(),
      rows: s.querySelectorAll('li.warning').length,
    })),
  )
}

const jump = (page: Page) => page.getByRole('navigation', { name: 'Jump to severity' })

test('a short list: each Severity heading shows its row count', async ({ page }) => {
  await addMeds(page, AT_OR_UNDER_COLLAPSE_THRESHOLD)
  await expect(jump(page)).toHaveCount(0)
  const all = await headingsVsRows(page)
  expect(all.length).toBeGreaterThan(0)
  for (const g of all) expect(g.heading).toMatch(new RegExp(`\\(${g.rows}\\)$`))
})

test('a collapsed list: counts follow "Show foods for"', async ({ page }) => {
  await addMeds(page, OVER_COLLAPSE_THRESHOLD)
  await expect(jump(page)).toHaveCount(1)
  const all = await headingsVsRows(page)
  expect(all.length).toBeGreaterThan(1)
  for (const g of all) expect(g.heading).toMatch(new RegExp(`\\(${g.rows}\\)$`))

  await page.getByLabel('Show foods for').selectOption('warfarin')
  const one = await headingsVsRows(page)
  for (const g of one) expect(g.heading).toMatch(new RegExp(`\\(${g.rows}\\)$`))
  expect(one.map((g) => g.heading)).not.toEqual(all.map((g) => g.heading))

  await page.getByLabel('Show foods for').selectOption('')
  expect((await headingsVsRows(page)).map((g) => g.heading)).toEqual(all.map((g) => g.heading))
})
