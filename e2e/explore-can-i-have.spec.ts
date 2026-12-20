import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const panel = (page: Page) => page.getByRole('complementary')
const ask = (page: Page, food = 'Grapefruit') =>
  panel(page).getByRole('button', { name: `Can I have ${food}?` })
const check = (page: Page) => page.getByRole('region', { name: 'Check a food' })

async function addMed(page: Page, med: string) {
  await page.goto('./?tab=meds&view=2d')
  const input = page.getByLabel('Add a medication')
  await input.fill(med)
  await input.press('Enter')
}

async function openFoodPanel(page: Page, food = 'grapefruit', name = 'Grapefruit') {
  await page.goto(`./?view=2d&node=food:${food}`)
  await expect(panel(page).getByRole('heading', { level: 2, name })).toBeVisible()
}

test('Can I have <Food>? opens My meds answering that Food, focus on the answer', async ({
  page,
}) => {
  await addMed(page, 'lovastatin')
  await openFoodPanel(page)

  const button = ask(page)
  const box = (await button.boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(44)
  expect(box.width).toBeGreaterThanOrEqual(44)
  await button.focus()
  await expect(button).toBeFocused()
  await button.press('Enter')

  await expect(page.getByRole('tab', { name: 'My meds' })).toHaveAttribute('aria-selected', 'true')
  const answer = check(page).getByRole('status')
  await expect(answer).toContainText('Grapefruit')
  await expect(answer).toContainText('interacts with Lovastatin')
  await expect(answer).toBeFocused()
  // A visible focus ring on the answer after a keyboard activation.
  expect(await answer.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
  await expect(check(page).getByRole('status')).toHaveCount(1)
  // The Medication list never enters the URL.
  expect(page.url()).not.toMatch(/lovastatin/i)
  expect(new URL(page.url()).search).not.toMatch(/ask|check|meds=/i)
})

test('Back returns to the Food panel it came from', async ({ page }) => {
  await addMed(page, 'lovastatin')
  await openFoodPanel(page)
  await ask(page).click()
  await expect(check(page).getByRole('status')).toContainText('Grapefruit')

  await page.goBack()
  await expect(page.getByRole('tab', { name: 'Explore' })).toHaveAttribute('aria-selected', 'true')
  await expect(panel(page).getByRole('heading', { level: 2, name: 'Grapefruit' })).toBeVisible()
})

test('with an empty list it still opens Can I have…? on that Food', async ({ page }) => {
  await openFoodPanel(page)
  await ask(page).click()
  const answer = check(page).getByRole('status')
  await expect(answer).toContainText('Add your medications first')
  await expect(answer).toContainText('Grapefruit')
  await expect(answer).toBeFocused()
})

test('only Food panels offer it', async ({ page }) => {
  await page.goto('./?view=2d&node=drug:lovastatin')
  await expect(panel(page).getByRole('heading', { level: 2, name: 'Lovastatin' })).toBeVisible()
  await expect(panel(page).getByRole('button', { name: /Can I have/ })).toHaveCount(0)
  await page.goto('./?view=2d&node=mechanism:cyp3a4-inhibition')
  await expect(panel(page).getByRole('heading', { level: 2 })).toBeVisible()
  await expect(panel(page).getByRole('button', { name: /Can I have/ })).toHaveCount(0)
})

test('the Food panel with the action is axe clean', async ({ page }) => {
  await openFoodPanel(page)
  await expect(ask(page)).toBeVisible()
  const { violations } = await new AxeBuilder({ page })
    .include('.panel')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations).toEqual([])
})

test('asking a second Food answers that one; My meds is axe clean after an ask', async ({
  page,
}) => {
  await addMed(page, 'lovastatin')
  await openFoodPanel(page)
  await ask(page).click()
  await expect(check(page).getByRole('status')).toContainText('Grapefruit')

  // The same session, again: Explore -> My meds -> Explore -> My meds.
  await page.goBack()
  await ask(page).click()
  await expect(check(page).getByRole('status')).toBeFocused()
  await page.goBack()
  await page.goto('./?view=2d&node=food:alcohol')
  await ask(page, 'Alcohol').click()
  const answer = check(page).getByRole('status')
  await expect(answer).toContainText('Alcohol')
  await expect(answer).not.toContainText('Grapefruit')
  await expect(answer).toBeFocused()
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations).toEqual([])
})

test('Back then Forward brings back the answer, focus on it, URL free of the Food', async ({
  page,
}) => {
  await addMed(page, 'lovastatin')
  await openFoodPanel(page)
  await ask(page).click()
  await expect(check(page).getByRole('status')).toContainText('Grapefruit')
  const url = page.url()

  await page.goBack()
  await expect(page.getByRole('tab', { name: 'Explore' })).toHaveAttribute('aria-selected', 'true')
  await page.goForward()
  await expect(page.getByRole('tab', { name: 'My meds' })).toHaveAttribute('aria-selected', 'true')
  const answer = check(page).getByRole('status')
  await expect(answer).toContainText('Grapefruit')
  await expect(answer).toContainText('interacts with Lovastatin')
  await expect(answer).toBeFocused()
  await expect(check(page).getByRole('status')).toHaveCount(1)
  expect(page.url()).toBe(url)
  expect(new URL(page.url()).search).not.toMatch(/lovastatin|ask|check/i)
})

test('an unknown Food in the history entry picks nothing and moves no focus', async ({ page }) => {
  await addMed(page, 'lovastatin')
  await openFoodPanel(page)
  await ask(page).click()
  await page.goBack()
  await page.evaluate(() => {
    history.pushState({ askedFood: 'no-such-food' }, '', '?tab=meds&view=2d')
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
  })
  await expect(page.getByRole('tab', { name: 'My meds' })).toHaveAttribute('aria-selected', 'true')
  await expect(check(page).getByRole('status')).toHaveCount(1)
  await expect(check(page).getByRole('status')).not.toContainText('no-such-food')
  await expect(check(page).getByRole('status')).not.toBeFocused()
})

test("a Food picked by hand after arriving is replaced by the entry's Food on Back then Forward", async ({
  page,
}) => {
  await addMed(page, 'lovastatin')
  await openFoodPanel(page)
  await ask(page).click()
  const input = page.getByLabel('Can I have…?')
  await input.fill('Alcohol')
  await input.press('Enter')
  await expect(check(page).getByRole('status')).toContainText('Alcohol')

  await page.goBack()
  await page.goForward()
  // The history entry carries the Food that was asked from Explore.
  await expect(check(page).getByRole('status')).toContainText('Grapefruit')
  await expect(check(page).getByRole('status')).toBeFocused()
})

test('two Back then Forward cycles restore the asked Food each time', async ({ page }) => {
  await addMed(page, 'lovastatin')
  await openFoodPanel(page)
  await ask(page).click()
  await page.goBack()
  await page.goForward()
  await expect(check(page).getByRole('status')).toContainText('Grapefruit')
  await page.goBack()
  await page.goForward()
  await expect(check(page).getByRole('status')).toContainText('Grapefruit')
  await expect(check(page).getByRole('status')).toBeFocused()
})
