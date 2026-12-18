import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { addMeds } from './meds-lists.ts'

// #370: warnings whose Interaction was reviewed after the previous visit read "New".
const seedVisit = (page: Page, visit: { previous: string | null; last: string }) =>
  page.addInitScript((v) => {
    // Only on the first load, so a reload sees what the app itself stored.
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('fdi:meds:visit', JSON.stringify(v))
    }
  }, visit)

// The shared helper does not wait for a warning; these specs do, so they wait here.
async function loadMedsAndWait(page: Page, meds: string[]) {
  await addMeds(page, meds)
  await expect(page.locator('li.warning').first()).toBeVisible()
}
const MEDS = ['warfarin', 'simvastatin']
const newBadge = (page: Page) => page.locator('.warning__new')

test('a returning person sees New, in the row name, and it survives a reload the same day', async ({
  page,
}) => {
  await seedVisit(page, { previous: null, last: '2020-01-01' })
  await loadMedsAndWait(page, MEDS)
  await expect(newBadge(page).first()).toBeVisible()
  const summary = page.locator('li.warning > details > summary', { has: newBadge(page) }).first()
  await expect(summary).toContainText('New')
  // Not colour-only: the word itself is the signal, and it is in the accessible name.
  await expect(newBadge(page).first()).toHaveText('New')
  const marked = await newBadge(page).count()
  await page.reload()
  await expect(page.locator('li.warning').first()).toBeVisible()
  expect(await newBadge(page).count()).toBe(marked)
})

test('a fresh profile sees no New', async ({ page }) => {
  await loadMedsAndWait(page, MEDS)
  await expect(newBadge(page)).toHaveCount(0)
  // The first visit is remembered: the same day still marks nothing.
  await page.reload()
  await expect(page.locator('li.warning').first()).toBeVisible()
  await expect(newBadge(page)).toHaveCount(0)
})

test('Interactions reviewed before the previous visit are not marked', async ({ page }) => {
  await seedVisit(page, { previous: '2999-01-01', last: '2999-01-01' })
  await loadMedsAndWait(page, MEDS)
  await expect(newBadge(page)).toHaveCount(0)
})

test('the visit date stays in the browser: nothing is sent', async ({ page }) => {
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET' || r.url().includes('visit')) sent.push(r.method() + ' ' + r.url())
  })
  await seedVisit(page, { previous: null, last: '2020-01-01' })
  await loadMedsAndWait(page, MEDS)
  expect(sent).toEqual([])
})

test('the New badge passes axe', async ({ page }) => {
  await seedVisit(page, { previous: null, last: '2020-01-01' })
  await loadMedsAndWait(page, MEDS)
  await expect(newBadge(page).first()).toBeVisible()
  await page
    .locator('li.warning > details')
    .evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)))
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`))).toEqual(
    [],
  )
})

test.describe('forced colours', () => {
  test.use({
    contextOptions: { forcedColors: 'active', reducedMotion: 'reduce' },
  })
  test('New keeps its outline, so the word is boxed without colour', async ({ page }) => {
    await seedVisit(page, { previous: null, last: '2020-01-01' })
    await loadMedsAndWait(page, MEDS)
    const badge = newBadge(page).first()
    await expect(badge).toBeVisible()
    await expect(badge).toHaveCSS('border-top-style', 'solid')
    await expect(badge).toHaveCSS('border-top-width', '1px')
    const [text, edge] = await badge.evaluate((el) => {
      const c = getComputedStyle(el)
      return [c.color, c.borderTopColor]
    })
    expect(edge).toBe(text)
  })
})
