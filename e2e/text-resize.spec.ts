import { expect, test, type Browser, type Page } from '@playwright/test'

// WCAG 1.4.4 Resize text (#359): app text follows the browser's default text size and controls
// grow with it. Desktop only: the phone project's clamp() sizes depend on the viewport width.
test.skip(({ isMobile }) => isMobile, 'default text size is a desktop setting')

const DEFAULT_PX = 16
const BIG_PX = 32

async function setDefaultFontSize(page: Page, px: number) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Page.enable')
  // `medium`, which the root font-size (and so 1rem) resolves to, follows the standard size.
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: px, fixed: px } })
}

async function addMeds(page: Page, meds: string[]) {
  const input = page.getByLabel('Add a medication')
  for (const m of meds) {
    await input.fill(m)
    await input.press('Enter')
  }
}

const screens: { name: string; open: (page: Page) => Promise<void> }[] = [
  {
    name: 'My meds list',
    async open(page) {
      await page.goto('./?tab=meds')
      await addMeds(page, ['warfarin', 'metformin'])
      await expect(page.getByRole('heading', { name: 'Foods to watch' })).toBeVisible()
    },
  },
  {
    name: 'My meds, opened row',
    async open(page) {
      await page.goto('./?tab=meds')
      await addMeds(page, ['warfarin'])
      await expect(page.getByRole('heading', { name: 'Foods to watch' })).toBeVisible()
      await page
        .locator('.meds')
        .evaluate((el) => el.querySelectorAll('details').forEach((d) => (d.open = true)))
      await expect(page.locator('.meds .warning .irow').first()).toBeVisible()
    },
  },
  {
    name: 'Can I have…?',
    async open(page) {
      await page.goto('./?tab=meds')
      await addMeds(page, ['metformin'])
      const food = page.getByLabel('Can I have…?')
      await food.fill('a meal')
      await food.press('Enter')
      await expect(
        page.getByRole('region', { name: 'Check a food' }).getByRole('status'),
      ).toContainText('Metformin')
    },
  },
  {
    name: 'Explore panel',
    async open(page) {
      await page.goto('./?node=drug:warfarin')
      await expect(page.locator('aside.panel .panel__title')).not.toHaveText('…')
      await expect(page.locator('svg.graph2d')).toBeVisible()
    },
  },
]

/** Computed font size of every element that holds text, in document order. */
const textSizes = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter(
        (el) =>
          [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()) &&
          // Map labels are 11px ÷ the fit zoom, which varies between loads: not comparable.
          !el.closest('svg') &&
          getComputedStyle(el).display !== 'none',
      )
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''}|${parseFloat(getComputedStyle(el).fontSize)}`,
      ),
  )

for (const screen of screens) {
  test(`${screen.name}: text doubles at 2× default size and no control clips`, async ({
    browser,
  }) => {
    const sizes: Record<number, string[]> = {}
    let clippedAtDefault: string[] = []
    for (const px of [DEFAULT_PX, BIG_PX]) {
      const context = await browser.newContext({ reducedMotion: 'reduce' })
      const page = await context.newPage()
      await setDefaultFontSize(page, px)
      await screen.open(page)
      sizes[px] = await textSizes(page)
      {
        const clipped = await page.evaluate(() =>
          [...document.querySelectorAll('input, button, summary, [role="tab"], .chip')]
            .filter((el) => el.getClientRects().length > 0 && !el.closest('svg'))
            .filter((el) => el.scrollHeight > el.clientHeight + 1)
            .map((el) => `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''}`),
        )
        // Absolutely positioned hit areas already overflow at the default size: only new clips count.
        if (px === DEFAULT_PX) clippedAtDefault = clipped
        else expect(clipped.filter((c) => !clippedAtDefault.includes(c))).toEqual([])
      }
      await context.close()
    }
    const small = sizes[DEFAULT_PX]!
    const big = sizes[BIG_PX]!
    expect(big.length).toBe(small.length)
    // Text that stayed in px keeps its size: list it.
    const stuck = small.filter(
      (s, i) => Number(big[i]!.split('|')[1]) !== Number(s.split('|')[1]) * 2,
    )
    expect(stuck).toEqual([])
  })
}

test('default size keeps today’s computed sizes', async ({ page }) => {
  await page.goto('./?tab=meds')
  await addMeds(page, ['warfarin'])
  await expect(page.getByRole('heading', { name: 'Foods to watch' })).toBeVisible()
  const px = (sel: string) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).fontSize)
  // Literals are the pre-#359 values.
  for (const [sel, size] of [
    ['body', '15px'],
    ['.meds h2', '28px'],
    ['.meds__sev h3', '18px'],
    ['.meds input', '16px'],
    ['.sev-meaning', '15px'],
    ['.mono-label', '12px'],
    ['.badge', '11px'],
    ['.app__footer-full', '14px'],
  ] as const) {
    expect(await px(sel), sel).toBe(size)
  }
})

/** Font size in px of each selector on a fresh page with the given default text size. */
async function sizesAt(
  browser: Browser,
  px: number,
  url: string,
  selectors: string[],
  viewport = { width: 1280, height: 720 },
  open: (page: Page) => Promise<void> = async () => {},
) {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport })
  const page = await context.newPage()
  await setDefaultFontSize(page, px)
  // The 3D chunk is blocked so ?view=3d shows the graph status notice (#154).
  await page.route(/render3d/, (route) => route.abort())
  await page.goto(url)
  await open(page)
  const sizes: number[] = []
  for (const sel of selectors) {
    const el = page.locator(sel).first()
    await expect(el).toBeVisible()
    sizes.push(await el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize)))
  }
  await context.close()
  return sizes
}

const restyled: { name: string; url: string; selector: string; size: number }[] = [
  { name: 'Severity legend', url: './', selector: '.legend summary', size: 12 },
  { name: 'jump links', url: './?node=drug:warfarin', selector: '.jump a', size: 13 },
  { name: 'Severity filter note', url: './', selector: '.sev-filter__note p', size: 13 },
  { name: 'graph status', url: './?view=3d', selector: '.graph-status__notice p', size: 15 },
]

for (const { name, url, selector, size } of restyled) {
  test(`${name}: keeps its default size and doubles at 2×`, async ({ browser }) => {
    const open = async (page: Page) => {
      // The note only shows while a Severity is off.
      if (selector.startsWith('.sev-filter'))
        await page.getByRole('button', { name: 'Minimal' }).click()
    }
    const [small] = await sizesAt(browser, DEFAULT_PX, url, [selector], undefined, open)
    const [big] = await sizesAt(browser, BIG_PX, url, [selector], undefined, open)
    expect(small).toBe(size)
    expect(big).toBe(size * 2)
  })
}

// #379: the pills were clamp(0.75rem, 3.6vw, 0.875rem); mid-range, the vw term ignored text size.
test('Severity filter pills double at 2× default size at a mid-range width', async ({
  browser,
}) => {
  const viewport = { width: 375, height: 812 }
  const [small] = await sizesAt(browser, DEFAULT_PX, './', ['.sev-filter__btn'], viewport)
  const [big] = await sizesAt(browser, BIG_PX, './', ['.sev-filter__btn'], viewport)
  expect(big).toBe(small! * 2)
})

test('Severity filter pills stay within 1px of the previous default size', async ({ browser }) => {
  // Previous values of clamp(0.75rem, 3.6vw, 0.875rem) at 16px.
  for (const [width, before] of [
    [320, 12],
    [375, 13.5],
    [1280, 14],
  ] as const) {
    const [size] = await sizesAt(browser, DEFAULT_PX, './', ['.sev-filter__btn'], {
      width,
      height: 720,
    })
    expect(Math.abs(size! - before), `${width}px`).toBeLessThanOrEqual(1)
  }
})
