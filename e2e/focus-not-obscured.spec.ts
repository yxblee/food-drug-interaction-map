import { expect, test, type Page } from '@playwright/test'
import { OVER_COLLAPSE_THRESHOLD } from './meds-lists.ts'

// WCAG 2.2 SC 2.4.11 Focus Not Obscured (#369): on a phone, Tab never lands on a control that is
// clipped by the viewport or hidden under a sticky/fixed bar. Runs on the mobile project only.

test.skip(({ isMobile }) => !isMobile, 'phone layout only')
// No smooth scrolling: the box is measured the moment focus lands.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

/**
 * Tabs `steps` times; returns what is wrong with each focused control (empty when all is well).
 * Fails if fewer than 10 controls took focus, or fewer than 5 inside `scope`, so a page that lost
 * its controls cannot pass.
 */
async function tabAudit(page: Page, steps: number, scope?: string) {
  const problems: string[] = []
  let none = 0
  let inScope = 0
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab')
    if (scope && (await page.locator(`${scope} :focus`).count())) inScope++
    const bad = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return 'none'
      const name = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`
      const vw = innerWidth
      const vh = innerHeight
      // One box per line: a link that wraps has a bounding box bigger than what it paints.
      for (const r of el.getClientRects()) {
        if (r.width === 0 || r.height === 0) continue
        if (r.left < 0 || r.top < 0 || r.right > vw || r.bottom > vh)
          return `${name} outside viewport`
        // The corners (inset 2px, clear of rounded edges) must hit the control, or a part of it.
        // An inline link's box is its font's content area, which neighbouring lines may overlap
        // without painting over it, so it is probed at mid-height instead.
        const inline = getComputedStyle(el).display === 'inline'
        const [top, bottom] = inline
          ? [r.top + r.height / 2, r.top + r.height / 2]
          : [r.top + 2, r.bottom - 2]
        for (const [x, y] of [
          [r.left + 2, top],
          [r.right - 2, top],
          [r.left + 2, bottom],
          [r.right - 2, bottom],
        ] as const) {
          const hit = document.elementFromPoint(x, y)
          if (hit && !el.contains(hit) && !hit.contains(el)) {
            return `${name} covered by ${hit.tagName.toLowerCase()}.${hit.className}`
          }
        }
      }
      return null
    })
    if (bad === 'none') none++
    else if (bad) problems.push(bad)
  }
  if (steps - none < 10) problems.push(`only ${steps - none} controls took focus`)
  if (scope && inScope < 5) problems.push(`only ${inScope} focus stops inside ${scope}`)
  return problems
}

async function addMeds(page: Page) {
  await page.goto('./?tab=meds')
  const med = page.getByLabel('Add a medication')
  for (const m of [...OVER_COLLAPSE_THRESHOLD, 'simvastatin', 'amlodipine', 'Eliquis']) {
    await med.fill(m)
    await med.press('Enter')
  }
}

test('My meds: every tabbed control is fully visible', async ({ page }) => {
  await addMeds(page)
  expect(await tabAudit(page, 60)).toEqual([])
})

test('Can I have…?: every tabbed control is fully visible', async ({ page }) => {
  await addMeds(page)
  const food = page.getByLabel('Can I have…?')
  await food.fill('grapefruit')
  await food.press('Enter')
  expect(await tabAudit(page, 60)).toEqual([])
})

test('About the data: every tabbed control is fully visible', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'About the data' }).click()
  await expect(page.getByRole('dialog', { name: 'About the data' })).toBeVisible()
  expect(await tabAudit(page, 40)).toEqual([])
})

test('Explore panel: every tabbed control is fully visible', async ({ page }) => {
  await page.goto('./?node=drug:warfarin')
  const panel = page.locator('aside.panel')
  await expect(panel.locator('.panel__title')).not.toHaveText('…')
  await panel.evaluate((el) => el.querySelectorAll('details').forEach((d) => (d.open = true)))
  expect(await tabAudit(page, 60, 'aside.panel')).toEqual([])
})
