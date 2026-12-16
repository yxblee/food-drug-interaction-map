import { expect, test, type Page } from '@playwright/test'
import { waitForRouteHandlersAtTeardown } from './route-teardown.ts'
import { OVER_COLLAPSE_THRESHOLD } from './meds-lists.ts'

waitForRouteHandlersAtTeardown()

async function addMeds(page: Page, meds: string[]) {
  await page.goto('./?tab=meds')
  const input = page.getByLabel('Add a medication')
  for (const m of meds) {
    await input.fill(m)
    await input.press('Enter')
  }
}

// Simvastatin's grapefruit warning is recorded against the Food group.
const FOOD = 'Grapefruit and relatives'
const NAME = `Open ${FOOD} in Explore`
const grapefruitRow = (page: Page) =>
  page.locator('section[aria-labelledby^="sev-"] li.warning', {
    has: page.getByRole('heading', { name: FOOD, exact: true }),
  })

async function expectGrapefruitInExplore(page: Page) {
  await expect(page).toHaveURL(/node=food(%3A|:)grapefruit-relatives/)
  await expect(page.getByRole('tab', { name: 'Explore' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('heading', { name: FOOD, level: 2 })).toBeVisible()
}

test('a Food warning row opens its Food in Explore from the keyboard', async ({ page }) => {
  await addMeds(page, ['simvastatin'])
  const link = grapefruitRow(page).getByRole('link', { name: NAME })
  await link.focus()
  await page.keyboard.press('Enter')
  await expectGrapefruitInExplore(page)
})

test('a modified click leaves the link to the browser, to open a new tab', async ({
  page,
  context,
}) => {
  await addMeds(page, ['simvastatin'])
  const newTab = context.waitForEvent('page', { timeout: 5000 })
  await grapefruitRow(page)
    .getByRole('link', { name: NAME })
    .click({ modifiers: ['ControlOrMeta'] })
  await (await newTab).close()
  await expect(page.getByRole('tab', { name: 'My meds' })).toHaveAttribute('aria-selected', 'true')
})

test('a row in a long list offers the link once opened', async ({ page }) => {
  await addMeds(page, OVER_COLLAPSE_THRESHOLD)
  const row = page.locator('section[aria-labelledby^="sev-"] li.warning').first()
  await expect(row.locator('> details')).not.toHaveAttribute('open')
  await row.locator('> details > summary').click()
  const food = (await row.getByRole('heading').textContent())!
  await row.getByRole('link', { name: `Open ${food} in Explore` }).click()
  await expect(page.getByRole('heading', { name: food, level: 2 })).toBeVisible()
})

test('a Can I have…? warning row offers the same link', async ({ page }) => {
  await addMeds(page, ['simvastatin'])
  const input = page.getByLabel('Can I have…?')
  await input.fill('grapefruit')
  await input.press('Enter')
  await page.getByRole('region', { name: 'Check a food' }).getByRole('link', { name: NAME }).click()
  await expectGrapefruitInExplore(page)
})

test('the link is a 44px target, reflows at 320px and shows in forced colours', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.emulateMedia({ forcedColors: 'active' })
  await addMeds(page, ['simvastatin'])
  const link = grapefruitRow(page).getByRole('link', { name: NAME })
  await expect(link).toBeVisible()
  await expect(link).toHaveCSS('text-decoration-line', 'underline')
  // Drawn in the system link colour, so it reads against any forced background.
  const linkText = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = 'LinkText'
    const { color } = getComputedStyle(probe)
    probe.remove()
    return color
  })
  await expect(link).toHaveCSS('color', linkText)
  const box = (await link.boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(44)
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.x + box.width).toBeLessThanOrEqual(320)
  expect(
    await page.locator('.meds').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(0)
})

test('print hides the link', async ({ page }) => {
  await addMeds(page, ['simvastatin'])
  const link = grapefruitRow(page).locator('a', { hasText: NAME })
  await expect(link).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(link).toBeHidden()
})
