import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// No rule is excluded or disabled. Not covered: axe gives no contrast verdict ("incomplete") for
// text drawn over the 2D map (node labels, legend, frosted controls). The token pairs are tested
// on solid backgrounds in apps/web/src/theme/tokens.test.ts, not the frosted composite.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/**
 * Fails with a "rule-id: target selector" entry per violating element. `content` is a selector for
 * the part under test, where contrast must have been measured.
 */
async function expectNoViolations(page: Page, content: string) {
  const { width } = page.viewportSize()!
  // As the person lands on it; with every disclosure open, which axe otherwise skips; then on a
  // screen tall enough to unclip scrolled text, which axe cannot measure for contrast.
  for (const state of ['landed', 'open', 'tall'] as const) {
    if (state === 'open')
      await page
        .locator('details')
        .evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)))
    if (state === 'tall') await page.setViewportSize({ width, height: 20_000 })
    const { violations, passes } = await new AxeBuilder({ page }).withTags(TAGS).analyze()
    expect(
      violations.flatMap((v) =>
        v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} (${n.failureSummary})`),
      ),
    ).toEqual([])
    if (state !== 'tall') continue
    // Guards against a vacuous pass.
    const measured = passes.find((p) => p.id === 'color-contrast')?.nodes ?? []
    expect(
      await page.evaluate(
        ([selectors, within]) => selectors.some((s) => document.querySelector(s)?.closest(within)),
        [measured.map((n) => n.target.join(' ')), content] as const,
      ),
      `contrast measured inside ${content}`,
    ).toBe(true)
  }
}

/** Explore on the 2D map: the 3D canvas is out of scope for axe. */
async function openExplore(page: Page, params = '') {
  await page.goto(`./?view=2d${params}`)
  // The nodes land after the empty svg does, past the default 5 s on a loaded runner.
  await expect(page.locator('svg.graph2d g.node').first()).toBeAttached({ timeout: 20_000 })
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`axe WCAG 2.2 AA, ${colorScheme}`, () => {
    // Reduced motion: no colour is measured mid-transition.
    test.use({ colorScheme, contextOptions: { reducedMotion: 'reduce' } })
    // Three axe runs per view, two over every row, are slow on CI.
    test.slow()

    test('My meds, empty', async ({ page }) => {
      await page.goto('./?tab=meds')
      await expect(page.getByLabel('Add a medication')).toBeEnabled()
      await expectNoViolations(page, '.meds__picker')
    })

    test('My meds, with a Medication list', async ({ page }) => {
      await page.goto('./?tab=meds')
      const input = page.getByLabel('Add a medication')
      // A Brand name, a Drug and a name outside the Dataset: every chip style.
      for (const name of ['Coumadin', 'Simvastatin', 'Notarealdrug']) {
        await input.fill(name)
        await input.press('Enter')
      }
      const chips = page.getByRole('list', { name: 'Your medications' })
      for (const name of ['Warfarin (Coumadin)', 'Simvastatin', 'Notarealdrug'])
        await expect(chips).toContainText(name)
      await expect(page.getByText('Not checked:')).toBeVisible()
      // Each Food warning loads its advice separately.
      await expect(page.locator('li.warning').first()).toBeVisible()
      await expect(page.locator('li.warning:not(:has(li.irow))')).toHaveCount(0)
      await expectNoViolations(page, 'li.irow')
    })

    test('My meds, a long list with one Food row opened', async ({ page }) => {
      await page.goto('./?tab=meds')
      const input = page.getByLabel('Add a medication')
      // Long enough that every Food row starts collapsed.
      for (const name of ['warfarin', 'levothyroxine', 'ciprofloxacin', 'metformin']) {
        await input.fill(name)
        await input.press('Enter')
      }
      const rows = page.locator('section[aria-labelledby^="sev-"] li.warning')
      await expect(rows.first()).toBeVisible()
      await expect(page.locator('li.warning:not(:has(li.irow))')).toHaveCount(0)
      await expect.poll(() => rows.count()).toBeGreaterThan(5)
      await expect(rows.locator('> details[open]')).toHaveCount(0)
      await rows.first().locator('> details > summary').click()
      await expect(rows.locator('> details[open] li.irow').first()).toBeVisible()
      await expectNoViolations(page, 'li.warning > details[open] li.irow')
    })

    test('My meds, Can I have…? with a Helpful pairing', async ({ page }) => {
      await page.goto('./?tab=meds')
      const med = page.getByLabel('Add a medication')
      await med.fill('metformin')
      await med.press('Enter')
      const food = page.getByLabel('Can I have…?')
      await food.fill('a meal')
      await food.press('Enter')
      await expect(page.locator('.foodcheck__helps li.irow--pairing')).toBeVisible()
      await expectNoViolations(page, '.foodcheck')
    })

    test('My meds, the Undo notice after removing a Medication', async ({ page }) => {
      // The notice lasts 10 s (UNDO_MS), less than the three axe runs take: stretch that one timer.
      await page.addInitScript(() => {
        const set = window.setTimeout.bind(window)
        window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) =>
          set(fn, ms === 10_000 ? 3_600_000 : ms, ...args)) as typeof window.setTimeout
      })
      await page.goto('./?tab=meds')
      const input = page.getByLabel('Add a medication')
      for (const name of ['warfarin', 'simvastatin']) {
        await input.fill(name)
        await input.press('Enter')
      }
      await expect(page.locator('li.warning').first()).toBeVisible()
      await page.getByRole('button', { name: 'Remove Simvastatin' }).click()
      const undo = page.getByRole('button', { name: 'Undo' })
      await expect(undo).toBeVisible()
      await expectNoViolations(page, '.meds__status:has(button)')
      await expect(undo).toBeVisible()
    })

    // No one Drug has both inherited rows and a Helpful pairing, so the Drug panel takes two.
    for (const [panel, node] of [
      ['Food', 'food:grapefruit'],
      ['Drug', 'drug:lovastatin'], // a Helpful pairing
      ['Drug with inherited rows', 'drug:alendronate'], // and jump links, collapsed rows
      ['Mechanism', 'mechanism:cyp3a4-inhibition'],
    ] as const) {
      test(`Explore, 2D map with a ${panel} panel`, async ({ page }) => {
        await openExplore(page, `&node=${node}`)
        await expect(page.getByRole('complementary').locator('li.irow').first()).toBeVisible()
        await expectNoViolations(page, '.panel li.irow')
      })
    }

    for (const [title, query, didYouMean] of [
      ['a typed query', 'grape', false],
      ['a misspelled query ("Did you mean")', 'grapefuit', true],
    ] as const) {
      test(`Explore, search suggestions for ${title}`, async ({ page }) => {
        await openExplore(page)
        await page.getByLabel('Search drugs, foods and mechanisms').fill(query)
        await expect(page.getByRole('option', { name: /Grapefruit/ }).first()).toBeVisible()
        await expect(page.getByText('Did you mean', { exact: true })).toBeVisible({
          visible: didYouMean,
        })
        await expectNoViolations(page, '.search__results [role="option"]')
      })
    }

    test('About the data', async ({ page }) => {
      await page.goto('./?view=2d')
      await page.getByRole('button', { name: 'About the data' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      // axe misreads the modal's top layer as overlapped and measures no contrast in it. The
      // page behind is inert and covered by the tests above.
      await page.addStyleTag({ content: '.app > :not(dialog) { visibility: hidden !important }' })
      await expectNoViolations(page, 'dialog')
    })
  })
}
