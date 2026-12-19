import { expect, test } from '@playwright/test'
import { addMeds } from './meds-lists.ts'
import { waitForRouteHandlersAtTeardown } from './route-teardown.ts'

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })
waitForRouteHandlersAtTeardown()

async function pick(page: import('@playwright/test').Page, meds: string[], food: string) {
  await addMeds(page, meds)
  const input = page.getByLabel('Can I have…?')
  await input.fill(food)
  await input.press('Enter')
  return page.getByRole('region', { name: 'Check a food' })
}

test('Copy on Can I have…? copies the Food, Medication, Severity, advice and disclaimer', async ({
  page,
}) => {
  const check = await pick(page, ['sildenafil'], 'grapefruit')
  await check.getByRole('button', { name: 'Copy answer for' }).click()
  await expect(
    check.locator('.foodcheck__notice').filter({ hasText: 'Copied to clipboard' }),
  ).toBeVisible()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('Food: Grapefruit')
  expect(text).toContain('Informational only, not medical advice.')
  expect(text).toMatch(/Grapefruit \(Sildenafil\)\. What to do: \S+/)
  expect(text).toMatch(/^(Avoid|Monitor|Caution)/m)
  expect(text).toContain('not exhaustive')
  expect(text).not.toContain('http')
})

test('Copy on Can I have…? lists a Helpful pairing, without a Severity, and names the Food', async ({
  page,
}) => {
  const check = await pick(page, ['metformin'], 'a meal')
  await check.getByRole('button', { name: 'Copy answer for' }).click()
  await expect(
    check.locator('.foodcheck__notice').filter({ hasText: 'Copied to clipboard' }),
  ).toBeVisible()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('Food: A meal')
  expect(text).toContain('Helps to take with')
  expect(text).toContain('Metformin with A meal')
  expect(text).not.toMatch(/^(Avoid|Monitor|Caution)/m)
  expect(text).toContain('not exhaustive')
})

test('Can I have…? keeps one status, and Copy notice is a polite live region', async ({ page }) => {
  const check = await pick(page, ['sildenafil'], 'grapefruit')
  await expect(check.getByRole('status')).toHaveCount(1)
  await check.getByRole('button', { name: 'Copy answer for' }).click()
  await expect(check.getByRole('status')).toHaveCount(1)
  await expect(check.locator('.foodcheck__notice')).toHaveAttribute('aria-live', 'polite')
  await expect(check.locator('.foodcheck__notice')).toHaveText('Copied to clipboard')
})

test('Copy on Can I have…? is at least 44 px square and hidden in print', async ({ page }) => {
  const check = await pick(page, ['sildenafil'], 'grapefruit')
  const copy = check.getByRole('button', { name: 'Copy answer for' })
  const box = (await copy.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
  await page.emulateMedia({ media: 'print' })
  await expect(copy).toBeHidden()
})

test('Copy on Can I have…? is absent before a Food is picked', async ({ page }) => {
  await addMeds(page, ['sildenafil'])
  await expect(
    page
      .getByRole('region', { name: 'Check a food' })
      .getByRole('button', { name: 'Copy answer for' }),
  ).toHaveCount(0)
})

test('the two Copy buttons have distinct accessible names that start with "Copy"', async ({
  page,
}) => {
  await pick(page, ['sildenafil'], 'grapefruit')
  const names = await page
    .getByRole('button', { name: /^Copy/ })
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim()))
  expect(names).toEqual(['Copy Foods to watch', 'Copy answer for Grapefruit'])
  await expect(page.getByRole('button', { name: 'Copy Foods to watch', exact: true })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Copy answer for Grapefruit', exact: true }),
  ).toBeVisible()
})
