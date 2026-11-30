import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const panel = (page: Page) => page.getByRole('complementary')
const addButton = (page: Page) => panel(page).getByRole('button', { name: /Add to My meds/ })
const openMeds = (page: Page) => panel(page).getByRole('button', { name: 'Open My meds' })
const chips = (page: Page) => page.getByRole('list', { name: 'Your medications' })

async function openPanel(page: Page, node: string, name: string) {
  await page.goto(`./?view=2d&node=${node}`)
  await expect(panel(page).getByRole('heading', { level: 2, name })).toBeVisible()
}

test('add a Drug from its panel, then see it and its Foods to watch in My meds', async ({
  page,
}) => {
  await openPanel(page, 'drug:lovastatin', 'Lovastatin')
  const add = panel(page).getByRole('button', { name: 'Add to My meds: Lovastatin' })
  expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  // Present and empty before the addition, so screen readers hear the change.
  const status = panel(page).getByRole('status')
  await expect(status).toHaveText('')

  const requests: string[] = []
  page.on('request', (r) => requests.push(`${r.url()} ${r.postData() ?? ''}`))
  await add.click()

  await expect(status).toHaveText('Lovastatin added to My meds')
  await expect(panel(page).getByText('On your list')).toBeVisible()
  await expect(addButton(page)).toHaveCount(0)
  // The button is gone: focus moves to what replaced it, not to the page.
  await expect(openMeds(page)).toBeFocused()
  expect((await openMeds(page).boundingBox())!.height).toBeGreaterThanOrEqual(44)

  await openMeds(page).click()
  await expect(page.getByRole('tab', { name: 'My meds' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByLabel('Add a medication')).toBeFocused()
  await expect(chips(page).getByRole('listitem')).toHaveText([/Lovastatin/])
  await expect(page.locator('li.warning').filter({ hasText: 'Grapefruit' }).first()).toBeVisible()
  expect(requests.filter((r) => /lovastatin/i.test(r))).toEqual([])

  await page.reload()
  await expect(chips(page)).toContainText('Lovastatin')
})

test('a Drug already on the list says so, and is never listed twice', async ({ page }) => {
  await page.goto('./?tab=meds&view=2d')
  const input = page.getByLabel('Add a medication')
  await input.fill('lovastatin')
  await input.press('Enter')
  await expect(chips(page)).toContainText('Lovastatin')

  await page.getByRole('tab', { name: 'Explore' }).click()
  await page.getByLabel('Search drugs, foods and mechanisms').fill('lovastatin')
  await page.getByRole('option', { name: /Lovastatin/ }).click()

  await expect(panel(page).getByText('On your list')).toBeVisible()
  await expect(openMeds(page)).toBeVisible()
  // Opening the panel does not pull focus to the link; only adding does.
  await expect(openMeds(page)).not.toBeFocused()
  await expect(addButton(page)).toHaveCount(0)
  // Nothing was added just now, so nothing is announced.
  await expect(panel(page).getByRole('status')).toHaveText('')
  await expect(panel(page).locator('li.irow').first()).toBeVisible()
  const { violations } = await new AxeBuilder({ page })
    .include('.panel')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations).toEqual([])

  await openMeds(page).click()
  await expect(chips(page).getByRole('listitem')).toHaveCount(1)
})

test('the control follows the Drug when the panel steps to another', async ({ page }) => {
  await openPanel(page, 'drug:alendronate', 'Alendronate')
  await addButton(page).click()
  await panel(page).getByRole('button', { name: 'Next drug' }).click()
  await expect(panel(page).getByRole('button', { name: 'Add to My meds: Aliskiren' })).toBeVisible()
  await expect(panel(page).getByRole('status')).toHaveText('')
  await panel(page).getByRole('button', { name: 'Previous drug' }).click()
  await expect(panel(page).getByText('On your list')).toBeVisible()
  await expect(panel(page).getByRole('status')).toHaveText('')
  await expect(openMeds(page)).not.toBeFocused()
})

test('a leftover "your meds" map link does not narrow the map on the first addition', async ({
  page,
}) => {
  await openPanel(page, 'drug:lovastatin&meds=1', 'Lovastatin')
  await addButton(page).click()
  await expect(panel(page).getByText('On your list')).toBeVisible()
  await expect(page.getByRole('button', { name: /Showing your meds/ })).toHaveCount(0)
  await expect(page).not.toHaveURL(/meds=1/)
})

for (const [what, node, name] of [
  ['Food', 'food:grapefruit', 'Grapefruit'],
  ['Mechanism', 'mechanism:cyp3a4-inhibition', 'CYP3A4 inhibition (gut)'],
  // A Drug class is never a Medication.
  ['Drug class', 'drug:tetracyclines', 'Tetracyclines'],
] as const) {
  test(`a ${what} panel has no Add to My meds control`, async ({ page }) => {
    await openPanel(page, node, name)
    await expect(panel(page).locator('li.irow').first()).toBeVisible()
    await expect(addButton(page)).toHaveCount(0)
    await expect(panel(page).getByText('On your list')).toHaveCount(0)
  })
}
