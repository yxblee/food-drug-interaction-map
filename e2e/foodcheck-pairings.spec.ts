import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { waitForRouteHandlersAtTeardown } from './route-teardown.ts'

waitForRouteHandlersAtTeardown()

async function checkFood(page: Page, meds: string[], food: string) {
  await page.goto('./')
  await page.getByRole('tab', { name: 'My meds' }).click()
  const med = page.getByLabel('Add a medication')
  for (const m of meds) {
    await med.fill(m)
    await med.press('Enter')
  }
  const input = page.getByLabel('Can I have…?')
  await input.fill(food)
  await input.press('Enter')
  return page.getByRole('region', { name: 'Check a food' })
}

test('Can I have…? names the Helpful pairing when the Food has no warning', async ({ page }) => {
  const check = await checkFood(page, ['metformin'], 'a meal')
  const answer = check.getByRole('status')
  await expect(answer).toContainText('Metformin')
  await expect(answer).toContainText(
    'A meal is a Helpful pairing for Metformin: see Helps to take with below.',
  )
  // The caveat stays wherever no warning exists.
  await expect(answer).toContainText('not exhaustive')
  const row = check.locator('li.irow--pairing', { hasText: 'Metformin' })
  await expect(row).toContainText('What the source says:')
  await expect(check.locator('.badge')).toHaveCount(0)
  await expect(check.locator('.warning')).toHaveCount(0)
  await row.locator('summary').click()
  await expect(row.getByRole('link').first()).toBeVisible()
  await expect(check.getByRole('status')).toHaveCount(1)
})

test('Can I have…? shows a warning and a Helpful pairing together', async ({ page }) => {
  await page.route('**/api/graph.json', async (route) => {
    const body = (await (await route.fetch()).json()) as { pairings: unknown[] }
    body.pairings = [
      {
        id: 'aged-cheeses--metformin',
        food: 'aged-cheeses',
        drug: 'metformin',
        mechanisms: [],
        summary: 'Fixture summary for aged-cheeses and metformin.',
        advice: 'Fixture: the label describes taking metformin with aged-cheeses.',
        citations: [
          { type: 'label', title: 'Fixture label', url: 'https://dailymed.nlm.nih.gov/x' },
        ],
        status: 'approved',
        source: 'curated',
        reviewed_at: '2026-11-17',
      },
    ]
    await route.fulfill({ json: body })
  })
  const check = await checkFood(page, ['linezolid', 'metformin'], 'aged cheeses')
  await expect(check.getByRole('status')).toContainText('interacts with Linezolid')
  await expect(check.getByRole('status')).toContainText(
    'Aged cheeses is also a Helpful pairing for Metformin: see Helps to take with below.',
  )
  await expect(check.locator('.warning .badge')).not.toHaveCount(0)
  const row = check.locator('li.irow--pairing', { hasText: 'Metformin' })
  await expect(row).toBeVisible()
  await expect(row.locator('.badge')).toHaveCount(0)
})

test('Can I have…? is unchanged for a Food with no Helpful pairing', async ({ page }) => {
  const check = await checkFood(page, ['simvastatin'], 'grapefruit')
  await expect(check.getByRole('status')).toHaveText(
    'Grapefruit interacts with Simvastatin on your list. Severity: Avoid.',
  )
  await expect(check.locator('li.irow--pairing')).toHaveCount(0)
})

test('Can I have…? with an empty list links to the Food in Explore', async ({ page }) => {
  const check = await checkFood(page, [], 'grapefruit')
  const answer = check.getByRole('status')
  await expect(answer).toContainText('Add your medications first')
  const link = answer.getByRole('link', { name: 'See what Grapefruit affects in Explore' })
  await expect(link).toHaveAttribute('href', '?node=food%3Agrapefruit')
  await link.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/node=food(%3A|:)grapefruit/)
  await expect(page.getByRole('tab', { name: 'Explore' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('heading', { name: 'Grapefruit', level: 2 })).toBeVisible()
})

test('Can I have…? with a Medication list has no Explore link', async ({ page }) => {
  const check = await checkFood(page, ['metformin'], 'grapefruit')
  await expect(check.getByRole('status')).toContainText('Grapefruit')
  await expect(check.getByRole('status').getByRole('link')).toHaveCount(0)
})

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Explore link, ${colorScheme}`, () => {
    test.use({ colorScheme, contextOptions: { reducedMotion: 'reduce' } })
    test('has no axe violations', async ({ page }) => {
      const check = await checkFood(page, [], 'grapefruit')
      await expect(check.getByRole('link', { name: /in Explore/ })).toBeVisible()
      const { violations } = await new AxeBuilder({ page })
        .include('.foodcheck')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(violations.map((v) => v.id)).toEqual([])
    })
  })
}
