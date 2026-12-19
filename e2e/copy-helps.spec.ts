import { expect, test, type Page } from '@playwright/test'
import { TWO_MEDICATIONS_ONE_WITH_PAIRINGS } from './meds-lists.ts'
import { waitForRouteHandlersAtTeardown } from './route-teardown.ts'

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })
waitForRouteHandlersAtTeardown()

async function copyFor(page: Page, meds: string[]) {
  await page.goto('./?tab=meds')
  const input = page.getByLabel('Add a medication')
  for (const med of meds) {
    await input.fill(med)
    await input.press('Enter')
  }
  await page.getByRole('button', { name: 'Copy Foods to watch' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Copied to clipboard' })).toBeVisible()
  return page.evaluate(() => navigator.clipboard.readText())
}

test('Copy includes Helps to take with, after the Foods to watch and without a Severity', async ({
  page,
}) => {
  const text = await copyFor(page, TWO_MEDICATIONS_ONE_WITH_PAIRINGS)
  const at = text.indexOf('Helps to take with')
  expect(at).toBeGreaterThan(text.indexOf('Foods to watch'))
  const helps = text.slice(at)
  expect(helps).toContain('Metformin with A meal')
  expect(helps).toContain('Not a warning')
  expect(helps).not.toMatch(/Avoid|Monitor|Caution|http/)
  // The same section is on screen.
  await expect(page.locator('section.meds__helps h3')).toHaveText('Helps to take with')
})

test('Copy follows "Show foods for": a narrowed list leaves out another Medication’s pairing', async ({
  page,
}) => {
  await page.goto('./?tab=meds')
  const input = page.getByLabel('Add a medication')
  for (const med of TWO_MEDICATIONS_ONE_WITH_PAIRINGS) {
    await input.fill(med)
    await input.press('Enter')
  }
  await page.getByLabel('Show foods for').selectOption({ label: 'Linezolid' })
  await page.getByRole('button', { name: 'Copy Foods to watch' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Copied to clipboard' })).toBeVisible()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).not.toContain('Metformin with')
})

test('Copy names the Drug class of an inherited Helpful pairing, as the screen does', async ({
  page,
}) => {
  // Test fixture: a statins class pairing that atorvastatin inherits. Real data has none yet.
  await page.route('**/api/graph.json', async (route) => {
    const body = await (await route.fetch()).json()
    body.pairings = [
      {
        id: 'a-meal--statins',
        food: 'a-meal',
        drug: 'statins',
        mechanisms: [],
        summary: 'Fixture summary.',
        advice: 'Fixture: the label describes taking it with a meal.',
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
  const text = await copyFor(page, ['atorvastatin'])
  const line = text
    .slice(text.indexOf('Helps to take with'))
    .split('\n')
    .find((l) => l.startsWith('- '))
  expect(line).toBe(
    '- Atorvastatin with A meal. Applies to Statins. What the source says: Fixture: the label describes taking it with a meal.',
  )
  // The screen shows the same class line.
  await expect(page.locator('section.meds__helps').getByText('Applies to Statins')).toBeVisible()
})
