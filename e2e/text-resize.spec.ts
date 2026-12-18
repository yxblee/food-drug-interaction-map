import { expect, test, type Browser, type Page } from '@playwright/test'
import { addMeds } from './meds-lists.ts'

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

/** Font size in px of the first match, on a fresh page with the given default text size. */
async function sizeAt(
  browser: Browser,
  px: number,
  {
    url,
    selector,
    viewport = { width: 1280, height: 720 },
    open,
  }: {
    url: string
    selector: string
    viewport?: { width: number; height: number }
    open?: (page: Page) => Promise<void>
  },
) {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport })
  const page = await context.newPage()
  await setDefaultFontSize(page, px)
  // The 3D chunk is blocked so ?view=3d shows the graph status notice (#154).
  await page.route(/render3d/, (route) => route.abort())
  await page.goto(url)
  await open?.(page)
  const el = page.locator(selector).first()
  await expect(el).toBeVisible()
  const size = await el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
  await context.close()
  return size
}

const restyled: {
  name: string
  url: string
  selector: string
  size: number
  open?: (page: Page) => Promise<void>
}[] = [
  { name: 'Severity legend', url: './', selector: '.legend summary', size: 12 },
  { name: 'jump links', url: './?node=drug:warfarin', selector: '.jump a', size: 13 },
  {
    name: 'Severity filter note',
    url: './',
    selector: '.sev-filter__note p',
    size: 13,
    // The note only shows while a Severity is off.
    open: (page) => page.getByRole('button', { name: 'Minimal' }).click(),
  },
  { name: 'graph status', url: './?view=3d', selector: '.graph-status__notice p', size: 15 },
]

for (const { name, size, ...target } of restyled) {
  test(`${name}: keeps its default size and doubles at 2×`, async ({ browser }) => {
    expect(await sizeAt(browser, DEFAULT_PX, target)).toBe(size)
    expect(await sizeAt(browser, BIG_PX, target)).toBe(size * 2)
  })
}

const pill = { url: './', selector: '.sev-filter__btn' }

// #379: the pills were clamp(0.75rem, 3.6vw, 0.875rem); mid-range, the vw term ignored text size.
test('Severity filter pills double at 2× default size at a mid-range width', async ({
  browser,
}) => {
  const target = { ...pill, viewport: { width: 375, height: 812 } }
  const small = await sizeAt(browser, DEFAULT_PX, target)
  expect(await sizeAt(browser, BIG_PX, target)).toBe(small * 2)
})

test('Severity filter pills stay within 1px of the previous default size', async ({ browser }) => {
  // Previous values of clamp(0.75rem, 3.6vw, 0.875rem) at 16px.
  for (const [width, before] of [
    [320, 12],
    [375, 13.5],
    [1280, 14],
  ] as const) {
    const size = await sizeAt(browser, DEFAULT_PX, { ...pill, viewport: { width, height: 720 } })
    expect(Math.abs(size - before), `${width}px`).toBeLessThanOrEqual(1)
  }
})

// #390: at 32 px text on phone windows the one-row pills spilled the row by a few px.
for (const width of [320, 375]) {
  test(`Severity filter pills stay inside their row at 2× on a ${width}px window`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 812 })
    await setDefaultFontSize(page, BIG_PX)
    await page.goto(pill.url)
    await expect(page.locator(pill.selector)).toHaveCount(4)
    const group = page.locator('.sev-filter__group')
    const spills = await group.evaluate((row) => {
      const box = row.getBoundingClientRect()
      return [...row.querySelectorAll('button')].flatMap((b) => {
        const r = b.getBoundingClientRect()
        const outside = Math.max(box.left - r.left, r.right - box.right)
        const clipped = b.scrollWidth - b.clientWidth
        return outside > 0.5 || clipped > 0 ? [{ pill: b.textContent, outside, clipped }] : []
      })
    })
    expect(spills).toEqual([])
    // The row itself stays on screen.
    const row = (await group.boundingBox())!
    expect(row.x + row.width).toBeLessThanOrEqual(width)
  })
}

// #399 (WCAG 1.4.10 Reflow): the header's Color toggle pushed the page past 320px at 32 px text.
for (const width of [320, 375]) {
  test(`page does not scroll sideways at 2× on a ${width}px window`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 })
    await setDefaultFontSize(page, BIG_PX)
    await page.goto('./')
    const toggle = page.getByRole('button', { name: 'Color' })
    await expect(toggle).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
    const box = (await toggle.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    // Focused, the whole ring (outline plus offset) stays on screen.
    await toggle.focus()
    const ring = await toggle.evaluate((el) => {
      const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(el)
      if (outlineStyle === 'none') throw new Error('focused Color toggle has no focus ring')
      const r = el.getBoundingClientRect()
      const out = parseFloat(outlineWidth) + Math.max(parseFloat(outlineOffset), 0)
      return { left: r.left - out, right: r.right + out }
    })
    expect(ring.left).toBeGreaterThanOrEqual(0)
    expect(ring.right).toBeLessThanOrEqual(width)
  })
}

// #411: the pills' padding squeezed with the viewport at in-between sizes, and .pill-button's own
// padding could override it. Each pill keeps one padding at every size, and its content fits.
for (const [width, px] of [
  [375, 19],
  [320, 32],
] as const) {
  test(`Severity filter pills keep their padding at ${px}px text on a ${width}px window`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 812 })
    await setDefaultFontSize(page, px)
    await page.goto(pill.url)
    await expect(page.locator(pill.selector)).toHaveCount(4)
    const pills = await page.locator(pill.selector).evaluateAll((els) =>
      els.map((b) => {
        const s = getComputedStyle(b)
        const r = b.getBoundingClientRect()
        return {
          pill: b.textContent,
          padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft],
          clipped: b.scrollWidth - b.clientWidth,
          w: r.width,
          h: r.height,
        }
      }),
    )
    for (const p of pills) {
      expect(p.padding, p.pill ?? '').toEqual(['6px', '10px', '6px', '10px'])
      expect(p.clipped, `${p.pill} clipped`).toBeLessThanOrEqual(0)
      expect(p.w, `${p.pill} width`).toBeGreaterThanOrEqual(44)
      expect(p.h, `${p.pill} height`).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
    // The row holds the pills too, not just each pill its own content.
    const group = (await page.locator('.sev-filter__group').boundingBox())!
    expect(group.x + group.width).toBeLessThanOrEqual(width)
    const last = (await page.locator(pill.selector).last().boundingBox())!
    expect(last.x + last.width).toBeLessThanOrEqual(group.x + group.width + 0.5)
  })
}

// #394 stays: under 19em of text the pills wrap, above it they keep one row.
for (const [width, wrap] of [
  [300, 'wrap'],
  [400, 'nowrap'],
] as const) {
  test(`Severity filter pills ${wrap} on a ${width}px window at the default text size`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 812 })
    await page.goto(pill.url)
    await expect(page.locator('.sev-filter__group')).toHaveCSS('flex-wrap', wrap)
  })
}
