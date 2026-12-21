import { expect, test } from '@playwright/test'
import { addMeds } from './meds-lists.ts'

// #448: the page title names the open Food, Drug, Mechanism or view, derived from the URL state
// and the Dataset. It never carries the Medication list or the asked Food.

const SITE = 'Food–Drug Interaction Map'
const named = (name: string) => `${name} – ${SITE}`

test('opening, switching and closing a panel, and Back/Forward, follow the title', async ({
  page,
}) => {
  await page.goto('./?view=2d')
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await expect(page).toHaveTitle(SITE)

  await page.goto('./?view=2d&node=food:grapefruit')
  await expect(page).toHaveTitle(named('Grapefruit'))

  await page.goto('./?view=2d&node=drug:simvastatin')
  await expect(page).toHaveTitle(named('Simvastatin'))

  await page.goto('./?view=2d&node=mechanism:cyp3a4-inhibition')
  await expect(page).toHaveTitle(named('CYP3A4 inhibition (gut)'))

  await page.getByRole('button', { name: 'Close panel' }).click()
  await expect(page).toHaveTitle(SITE)
})

test('changing tab changes the title', async ({ page }) => {
  await page.goto('./?view=2d&node=food:grapefruit')
  await expect(page).toHaveTitle(named('Grapefruit'))
  await page.getByRole('tab', { name: 'My meds' }).click()
  await expect(page).toHaveTitle(named('My meds'))
  await page.goBack()
  await expect(page).toHaveTitle(named('Grapefruit'))
  await page.goForward()
  await expect(page).toHaveTitle(named('My meds'))
})

test('an id that is not in the Dataset leaves the plain site name', async ({ page }) => {
  await page.goto('./?view=2d&node=drug:no-such-drug')
  await expect(page.getByRole('tab', { name: 'Explore' })).toBeVisible()
  await expect(page).toHaveTitle(SITE)
})

test('switching panels in the app, and Back/Forward, follow the title', async ({ page }) => {
  await page.goto('./?view=2d&node=food:grapefruit')
  await expect(page).toHaveTitle(named('Grapefruit'))
  await page.getByRole('button', { name: 'Next food' }).click()
  await expect.poll(() => page.title()).not.toBe(named('Grapefruit'))
  const next = await page.title()
  expect(next).toMatch(/\S – Food–Drug Interaction Map$/)
  expect(next).not.toBe(SITE)
  await page.getByRole('tab', { name: 'My meds' }).click()
  await expect(page).toHaveTitle(named('My meds'))
  await page.goBack()
  await expect(page).toHaveTitle(next)
  await page.goForward()
  await expect(page).toHaveTitle(named('My meds'))
})

test('a direct My meds link keeps the site name until the graph loads', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/api/graph.json', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('./?tab=meds', { waitUntil: 'commit' })
  await expect(page).toHaveTitle(SITE)
  release()
  await expect(page).toHaveTitle(named('My meds'))
})

test('My meds never puts a Medication, Brand name or asked Food in the title', async ({ page }) => {
  await addMeds(page, ['simvastatin'])
  await expect(page).toHaveTitle(named('My meds'))
  // A node left in the URL on My meds stays out of the title.
  await page.goto('./?tab=meds&node=drug:simvastatin')
  await expect(page.getByLabel('Add a medication')).toBeVisible()
  await expect(page).toHaveTitle(named('My meds'))
  // A Brand name is a Medication too.
  await addMeds(page, ['Zocor'])
  await expect(page).toHaveTitle(named('My meds'))
})

test('a Food left in the URL on My meds stays out of the title', async ({ page }) => {
  await page.goto('./?tab=meds&node=food:grapefruit')
  await expect(page.getByLabel('Add a medication')).toBeVisible()
  await expect(page).toHaveTitle(named('My meds'))
})

test('an asked Food stays out of the My meds title', async ({ page }) => {
  await addMeds(page, ['simvastatin'])
  const food = page.getByLabel('Can I have…?')
  await food.fill('grapefruit')
  await food.press('Enter')
  await expect(
    page.getByRole('region', { name: 'Check a food' }).getByRole('status'),
  ).toContainText('Grapefruit')
  await expect(page).toHaveTitle(named('My meds'))
})
