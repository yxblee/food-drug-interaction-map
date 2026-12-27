import { expect, test, type Page } from '@playwright/test'

import { OVER_COLLAPSE_THRESHOLD, AT_OR_UNDER_COLLAPSE_THRESHOLD } from './meds-lists.ts'

const rows = (page: Page) => page.locator('section[aria-labelledby^="sev-"] li.warning')
async function open(page: Page, meds: string[]) {
  await page.goto('./?tab=meds')
  const input = page.getByLabel('Add a medication')
  for (const m of meds) {
    await input.fill(m)
    await input.press('Enter')
  }
  await expect(rows(page).first()).toBeVisible()
}

test('a short list looks as it does today: no jump links, no collapsed rows', async ({ page }) => {
  await open(page, AT_OR_UNDER_COLLAPSE_THRESHOLD)
  expect(await rows(page).count()).toBeLessThanOrEqual(5)
  await expect(page.locator('li.warning--collapsed')).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Jump to severity' })).toHaveCount(0)
  // Avoid and Caution keep their advice up front: open by default.
  const upFront = page.locator('.meds__sev:has(#sev-avoid, #sev-caution) li.warning > details')
  expect(await upFront.count()).toBeGreaterThan(0)
  await expect(upFront.and(page.locator(':not([open])'))).toHaveCount(0)
})

test('a long list collapses every Food to one line that opens to its advice', async ({ page }) => {
  await open(page, OVER_COLLAPSE_THRESHOLD)
  expect(await rows(page).count()).toBeGreaterThan(5)
  const all = await rows(page).count()
  await expect(page.locator('section[aria-labelledby^="sev-"] li.warning > details')).toHaveCount(
    all,
  )
  await expect(
    page.locator('section[aria-labelledby^="sev-"] li.warning > details[open]'),
  ).toHaveCount(0)
  // Name, Drugs and Severity badge on the one line.
  const first = page
    .locator('section[aria-labelledby^="sev-"] li.warning > details > summary')
    .first()
  await expect(first.locator('.warning__name')).toBeVisible()
  await expect(first.locator('.warning__drugs')).toBeVisible()
  await expect(first.locator('.badge').first()).toBeVisible()
  // Opening shows the advice.
  await first.click()
  await expect(
    page.locator('section[aria-labelledby^="sev-"] li.warning > details[open] .irow').first(),
  ).toBeVisible()
})

test('a jump link moves focus to its Severity heading', async ({ page }) => {
  await open(page, OVER_COLLAPSE_THRESHOLD)
  const nav = page.getByRole('navigation', { name: 'Jump to severity' })
  await expect(nav).toBeVisible()
  const links = nav.getByRole('link')
  expect(await links.count()).toBeGreaterThanOrEqual(2)
  const last = links.last()
  const target = (await last.getAttribute('href'))!.slice(1)
  await last.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator(`#${target}`)).toBeFocused()
})

test('print keeps every row expanded', async ({ page }) => {
  await open(page, OVER_COLLAPSE_THRESHOLD)
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.warning')].every((w) => w.querySelector('.irow')),
  )
  await page.emulateMedia({ media: 'print' })
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await expect(
    page.locator('section[aria-labelledby^="sev-"] li.warning > details:not([open])'),
  ).toHaveCount(0)
})

test('the Helps to take with jump link focuses its heading', async ({ page }) => {
  await open(page, OVER_COLLAPSE_THRESHOLD)
  const link = page.getByRole('navigation', { name: 'Jump to severity' }).getByRole('link', {
    name: 'Helps to take with',
  })
  await link.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#helps-title')).toBeFocused()
})

test('at 375px a long list is collapsed', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await open(page, OVER_COLLAPSE_THRESHOLD)
  await expect(page.getByRole('navigation', { name: 'Jump to severity' })).toBeVisible()
  await expect(
    page.locator('section[aria-labelledby^="sev-"] li.warning > details[open]'),
  ).toHaveCount(0)
})

test('at 375px a short list has no jump links', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await open(page, AT_OR_UNDER_COLLAPSE_THRESHOLD)
  await expect(page.getByRole('navigation', { name: 'Jump to severity' })).toHaveCount(0)
})

// #280: a row the person opened stays open, and is not remounted, across the 5-warning threshold.
const row = (page: Page, food: string) =>
  rows(page).filter({ has: page.locator('.warning__name', { hasText: food }) })
const mark = (page: Page, food: string) =>
  row(page, food).evaluate((el) => ((el as HTMLElement & { __kept?: boolean }).__kept = true))
const kept = (page: Page, food: string) =>
  row(page, food).evaluate((el) => !!(el as HTMLElement & { __kept?: boolean }).__kept)

test('a row opened in a long list stays open, same node, once narrowed under the threshold', async ({
  page,
}) => {
  await open(page, AT_OR_UNDER_COLLAPSE_THRESHOLD)
  const food = (await rows(page).first().locator('.warning__name').innerText()).trim()
  await open(page, OVER_COLLAPSE_THRESHOLD.slice(0, 3))
  expect(await rows(page).count()).toBeGreaterThan(5)
  await row(page, food).locator(':scope > details > summary').click()
  await row(page, food).locator(':scope > details > summary').focus()
  await mark(page, food)
  await page.getByLabel('Show foods for').selectOption({ label: 'Metformin' })
  expect(await rows(page).count()).toBeLessThanOrEqual(5)
  await expect(row(page, food).locator(':scope > details')).toHaveJSProperty('open', true)
  expect(await kept(page, food)).toBe(true)
  await expect(row(page, food).locator(':scope > details > summary')).toBeFocused()
})

test('a row opened in a short list stays open across the threshold; untouched rows follow it', async ({
  page,
}) => {
  await open(page, AT_OR_UNDER_COLLAPSE_THRESHOLD)
  const food = (await rows(page).first().locator('.warning__name').innerText()).trim()
  const summary = row(page, food).locator(':scope > details > summary')
  await summary.click() // closes the up-front row
  await summary.click() // the person opens it
  await expect(row(page, food).locator(':scope > details')).toHaveJSProperty('open', true)
  await mark(page, food)
  const input = page.getByLabel('Add a medication')
  for (const m of OVER_COLLAPSE_THRESHOLD.slice(0, 3)) {
    await input.fill(m)
    await input.press('Enter')
  }
  expect(await rows(page).count()).toBeGreaterThan(5)
  await expect(row(page, food).locator(':scope > details')).toHaveJSProperty('open', true)
  expect(await kept(page, food)).toBe(true)
  const others = page.locator('section[aria-labelledby^="sev-"] li.warning > details[open]')
  await expect(others).toHaveCount(1)
})

// #290: removing a Medication (chip ✕) across the threshold, then Undo back over it.
// A Food can move between Severity groups when a Medication goes, so only its open state is kept, not its node.
// Ferrous sulfate's Monitor Food (Dairy) is closed by default in a short list, so staying open is the person's choice.
test('an opened row survives Remove and Undo across the threshold', async ({ page }) => {
  await open(page, ['ferrous sulfate'])
  const food = (
    await page
      .locator('section[aria-labelledby="sev-monitor"] li.warning .warning__name')
      .first()
      .innerText()
  ).trim()
  const input = page.getByLabel('Add a medication')
  for (const m of ['warfarin', 'ciprofloxacin', 'metformin']) {
    await input.fill(m)
    await input.press('Enter')
  }
  expect(await rows(page).count()).toBeGreaterThan(5)
  await row(page, food).locator(':scope > details > summary').click()
  const expectOpen = () =>
    expect(row(page, food).locator(':scope > details')).toHaveJSProperty('open', true)
  await expectOpen()

  const groupOf = () =>
    row(page, food).evaluate((e) => e.closest('section')?.getAttribute('aria-labelledby'))
  const before = await groupOf()
  let removed = ''
  for (const m of ['warfarin', 'ciprofloxacin', 'metformin']) {
    if ((await rows(page).count()) <= 5) break
    removed = m
    await page.getByRole('button', { name: new RegExp(`^Remove ${m}`, 'i') }).click()
    await expect(page.getByRole('button', { name: new RegExp(`^Remove ${m}`, 'i') })).toHaveCount(0)
    await expectOpen()
  }
  expect(removed).not.toBe('')
  expect(await groupOf()).not.toBe(before) // the Food moved Severity group, so its row remounted
  expect(await rows(page).count()).toBeLessThanOrEqual(5)
  // Untouched rows take the short-list default: Caution up front.
  const caution = page.locator('section[aria-labelledby="sev-caution"] li.warning > details')
  expect(await caution.count()).toBeGreaterThan(0)
  await expect(caution.and(page.locator(':not([open])'))).toHaveCount(0)

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => rows(page).count()).toBeGreaterThan(5)
  await expectOpen()
})

// #300: removing a Medication moves a Food between Severity groups; a row the person never opened stays closed.
test('an untouched row stays closed when Remove moves a Food between groups', async ({ page }) => {
  await open(page, OVER_COLLAPSE_THRESHOLD)
  expect(await rows(page).count()).toBeGreaterThan(5)
  const groups = () =>
    rows(page).evaluateAll((els) =>
      Object.fromEntries(
        els.map((e) => [
          e.querySelector('.warning__name')!.textContent!.trim(),
          e.closest('section')!.getAttribute('aria-labelledby'),
        ]),
      ),
    )
  let moved = false
  for (const m of ['metformin', 'ciprofloxacin', 'warfarin']) {
    const before = await groups()
    const btn = page.getByRole('button', { name: new RegExp(`^Remove ${m}`, 'i') })
    await btn.click()
    await expect(btn).toHaveCount(0)
    if ((await rows(page).count()) <= 5) break // a short list opens Caution up front
    const after = await groups()
    if (Object.keys(after).some((f) => f in before && after[f] !== before[f])) moved = true
    await expect(rows(page).locator(':scope > details[open]')).toHaveCount(0)
  }
  // The removals above must move a Food between groups while the list stays long, or this test proves nothing.
  expect(moved, 'no removal moved a Food between groups above the threshold').toBe(true)
})
