import { expect, type Page } from '@playwright/test'
import { ONE_MEDICATION_WITH_PAIRINGS } from './meds-lists.ts'

// "Helps to take with" on My meds (#helps-title) and under "Can I have…?" (#foodcheck-helps-title).
export const helpsHeading = (page: Page, withMeal: boolean) =>
  page.locator(withMeal ? '#foodcheck-helps-title' : '#helps-title')

// .last(): outer sections that contain the inner one would match first.
export const helpsSection = (page: Page, withMeal: boolean) =>
  page.locator('section', { has: helpsHeading(page, withMeal) }).last()

/** Lists metformin on My meds; with `withMeal`, also checks "a meal". Waits for the section to show. */
export async function openHelps(page: Page, withMeal: boolean) {
  await page.goto('./?tab=meds')
  const med = page.getByLabel('Add a medication')
  for (const m of ONE_MEDICATION_WITH_PAIRINGS) {
    await med.fill(m)
    await med.press('Enter')
  }
  if (withMeal) {
    const food = page.getByLabel('Can I have…?')
    await food.fill('a meal')
    await food.press('Enter')
  }
  await med.blur()
  // Without the section the checks that follow would measure nothing and pass.
  await expect(helpsHeading(page, withMeal)).toHaveText('Helps to take with')
  await expect(helpsHeading(page, withMeal)).toBeVisible()
}
