import { expect, test, type Page } from '@playwright/test'
import { waitForRouteHandlersAtTeardown } from './route-teardown.ts'

waitForRouteHandlersAtTeardown()

async function addMeds(page: Page, meds = ['simvastatin', 'Coumadin']) {
  await page.goto('./?tab=meds')
  const input = page.getByLabel('Add a medication')
  for (const m of meds) {
    await input.fill(m)
    await input.press('Enter')
  }
}

const picker = (page: Page) => page.getByRole('combobox', { name: 'Show foods for' })
const rows = (page: Page) => page.locator('.meds__results .warning__name')
const summary = (page: Page) => page.locator('.meds__results > [role="status"]')

test('the control needs two Medications', async ({ page }) => {
  await addMeds(page, ['simvastatin'])
  await expect(rows(page).first()).toBeVisible()
  await expect(picker(page)).toHaveCount(0)
  await page.getByLabel('Add a medication').fill('warfarin')
  await page.getByLabel('Add a medication').press('Enter')
  await expect(picker(page)).toBeVisible()
})

test('one Medication narrows rows, summary and jump links; All restores', async ({ page }) => {
  await addMeds(page)
  const all = await rows(page).allTextContents()
  const allSummary = await summary(page).textContent()
  const jump = page.getByRole('navigation', { name: 'Jump to severity' })
  const allJump = await jump.textContent()

  await picker(page).selectOption({ label: 'Warfarin (Coumadin)' })
  await expect(rows(page).filter({ hasText: 'Leafy greens' })).toHaveCount(1)
  await expect(rows(page).filter({ hasText: 'Grapefruit' })).toHaveCount(0)
  await expect(
    page.locator('.meds__results .warning__drugs').filter({ hasText: 'Simvastatin' }),
  ).toHaveCount(0)
  const n = await rows(page).count()
  await expect(summary(page)).toContainText(`${n} foods to watch for Warfarin`)
  expect(await jump.textContent().catch(() => null)).not.toBe(allJump)
  // Severity order is kept.
  const order = ['sev-avoid', 'sev-caution', 'sev-monitor', 'sev-minimal']
  const ids = await page
    .locator('.meds__sev h3[id^="sev-"]')
    .evaluateAll((hs) => hs.map((h) => h.id))
  expect(ids).toEqual(order.filter((o) => ids.includes(o)))
  expect(page.url()).not.toContain('warfarin')

  await picker(page).selectOption({ label: 'All medications' })
  await expect(rows(page)).toHaveText(all)
  await expect(summary(page)).toHaveText(allSummary!)
  await page.reload()
  await expect(picker(page)).toHaveValue('')
})

test('the select keeps focus while the Severity groups change under it', async ({ page }) => {
  await addMeds(page, ['simvastatin', 'warfarin'])
  await picker(page).focus()
  for (const choice of ['warfarin', 'simvastatin', '']) {
    await picker(page).selectOption(choice)
    await expect(picker(page)).toBeFocused()
  }
})

test('removing the chosen Medication returns to All, and Undo stays there', async ({ page }) => {
  await addMeds(page, ['simvastatin', 'warfarin', 'amlodipine'])
  await picker(page).selectOption('warfarin')
  await page.getByRole('button', { name: 'Remove Warfarin' }).click()
  await expect(picker(page)).toHaveValue('')
  await expect(rows(page).filter({ hasText: 'Grapefruit' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(picker(page)).toHaveValue('')
  await expect(rows(page).filter({ hasText: 'Leafy greens' })).toHaveCount(1)
})

test('dropping to one Medication ends the narrowing for good', async ({ page }) => {
  await addMeds(page)
  await picker(page).selectOption('warfarin')
  await page.getByRole('button', { name: 'Remove Simvastatin' }).click()
  await expect(picker(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(picker(page)).toHaveValue('')
})

test('Copy and the printed page name the Medications covered', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await addMeds(page)
  const head = page.locator('.meds__printhead')
  const copied = async () => {
    await page.getByRole('button', { name: 'Copy' }).click()
    await expect(page.getByText('Copied to clipboard')).toBeVisible()
    return page.evaluate(() => navigator.clipboard.readText())
  }
  await expect(head).toContainText('Foods to watch for Simvastatin, Warfarin.')
  expect(await copied()).toContain('Medications covered: Simvastatin, Warfarin.')

  await picker(page).selectOption('warfarin')
  await expect(head).toContainText('Foods to watch for Warfarin only.')
  const text = await copied()
  expect(text).toContain('Medications covered: Warfarin only.')
  expect(text).not.toContain('Simvastatin')

  await page.emulateMedia({ media: 'print' })
  await expect(head).toBeVisible()
  await expect(picker(page)).toBeHidden()
})

test('Copy and Print name not-checked entries, even when narrowed to one Medication', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await addMeds(page, ['simvastatin', 'warfarin', 'Eliquis', 'Zzyzxine'])
  await picker(page).selectOption('warfarin')
  const line = 'Not checked (not in our dataset): Eliquis, Zzyzxine.'
  await page.getByRole('button', { name: 'Copy' }).click()
  await expect(page.getByText('Copied to clipboard')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    `Medications covered: Warfarin only.\n${line}`,
  )
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.meds__printhead').getByText(line)).toBeVisible()
})

test('a list of only not-checked names can still be copied and printed', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('./?tab=meds')
  await page.getByLabel('Add a medication').fill('Zzyzxine')
  await page.getByLabel('Add a medication').press('Enter')
  const line = 'Not checked (not in our dataset): Zzyzxine.'
  await page.getByRole('button', { name: 'Copy' }).click()
  await expect(page.getByText('Copied to clipboard')).toBeVisible()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain(line)
  expect(text).not.toContain('Add medications')
  await expect(page.getByRole('button', { name: 'Print' })).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.meds__printhead').getByText(line)).toBeVisible()
  await expect(page.getByText('Add the medications you take')).toBeHidden()
})

test('phone: 44px control, first Avoid Food on the first screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await addMeds(page, ['simvastatin', 'amlodipine', 'warfarin', 'Eliquis'])
  expect((await picker(page).boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const footerTop = (await page.getByRole('contentinfo').boundingBox())!.y
  const lead = (await page
    .locator('section.meds__sev', { has: page.locator('#sev-avoid') })
    .locator('.warning__lead')
    .first()
    .boundingBox())!
  expect(lead.y + lead.height).toBeLessThanOrEqual(footerTop)
})

test('phone: an opened row stays open as the first Severity group changes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  // Lithium has only Monitor Foods, so its group leads once Simvastatin's Avoid group is gone.
  await addMeds(page, ['simvastatin', 'lithium'])
  const row = page
    .locator('.meds__results .warning', { has: page.getByRole('heading', { name: 'Coffee' }) })
    .locator('details')
    .first()
  await row.locator('summary').first().click()
  await expect(row).toHaveAttribute('open')

  for (const choice of ['lithium', '']) {
    await picker(page).selectOption(choice)
    await expect(row).toHaveAttribute('open')
  }
  await page.getByRole('button', { name: 'Remove Simvastatin' }).click()
  await expect(page.locator('#sev-avoid')).toHaveCount(0)
  await expect(row).toHaveAttribute('open')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('#sev-avoid')).toHaveCount(1)
  await expect(row).toHaveAttribute('open')
})
