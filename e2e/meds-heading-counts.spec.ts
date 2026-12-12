import { expect, test, type Page } from '@playwright/test'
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

// A short list shows rows open; a long one collapses them. Both forms carry the count.
const LISTS = {
  short: ['simvastatin', 'warfarin'],
  collapsed: ['warfarin', 'levothyroxine', 'ciprofloxacin', 'metformin'],
}
for (const [form, meds] of Object.entries(LISTS)) {
  test(`each Severity heading shows its row count, and it follows "Show foods for" (${form})`, async ({
    page,
  }) => {
    await addMeds(page, meds)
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
}
