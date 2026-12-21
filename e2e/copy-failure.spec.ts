import { expect, test } from '@playwright/test'
import { addMeds } from './meds-lists.ts'
import { waitForRouteHandlersAtTeardown } from './route-teardown.ts'

waitForRouteHandlersAtTeardown()

const DENIED = "Couldn't copy. Try Print instead"

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('denied'))
  })
})

test('Copy on Can I have…? says Couldn’t copy when the clipboard write is refused', async ({
  page,
}) => {
  await addMeds(page, ['sildenafil'])
  const input = page.getByLabel('Can I have…?')
  await input.fill('grapefruit')
  await input.press('Enter')
  const check = page.getByRole('region', { name: 'Check a food' })
  await check.getByRole('button', { name: 'Copy answer for' }).click()
  await expect(check.locator('.foodcheck__notice')).toHaveText(DENIED)
})

test('Copy Foods to watch says Couldn’t copy when the clipboard write is refused', async ({
  page,
}) => {
  await page.goto('./?tab=meds')
  const input = page.getByLabel('Add a medication')
  await input.fill('warfarin')
  await input.press('Enter')
  const copy = page.getByRole('button', { name: 'Copy Foods to watch' })
  await expect(copy).toBeEnabled()
  await copy.click()
  await expect(page.getByRole('status').filter({ hasText: DENIED })).toBeVisible()
})
