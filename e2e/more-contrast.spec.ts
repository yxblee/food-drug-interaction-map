import { expect, test, type Page } from '@playwright/test'
import { PALETTES, SEVERITY_COLORS } from '../apps/web/src/theme/tokens.ts'

// #449: when the device asks for more contrast (prefers-contrast: more), secondary text reaches
// 7:1 (WCAG 1.4.6) and the borders of controls reach 4.5:1, in both colour schemes and with the
// Color tint on. Ratios come from computed colours, composited over the page paper.

const EYEBROW_TEXT = '.meds__privacy' // --muted text
const INPUT = '.meds input[role=combobox]' // --muted outline
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
const MUTED = { light: rgb(PALETTES.grey.light.muted), dark: rgb(PALETTES.grey.dark.muted) }
const PILL = '.pill-button' // --btn-border outline, --btn-label text

/** Contrast of a computed foreground over a computed background, alpha composited in a canvas. */
async function ratio(page: Page, fg: { sel: string; prop: string; on?: string }) {
  return page.evaluate((fg) => {
    const el = document.querySelector(fg.sel)!
    const px = (css: string, under: [number, number, number]) => {
      const c = document.createElement('canvas')
      c.width = c.height = 1
      const x = c.getContext('2d', { willReadFrequently: true })!
      x.fillStyle = `rgb(${under.join(',')})`
      x.fillRect(0, 0, 1, 1)
      x.fillStyle = css
      x.fillRect(0, 0, 1, 1)
      const d = x.getImageData(0, 0, 1, 1).data
      return [d[0]!, d[1]!, d[2]!] as [number, number, number]
    }
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!)
    }
    const base = px(getComputedStyle(document.body).backgroundColor, [255, 255, 255])
    const front = px(getComputedStyle(el).getPropertyValue(fg.prop), base)
    const back = fg.on
      ? px(getComputedStyle(document.querySelector(fg.on)!).backgroundColor, base)
      : base
    const [hi, lo] = [lum(front), lum(back)].sort((a, b) => b - a)
    return (hi! + 0.05) / (lo! + 0.05)
  }, fg)
}

for (const scheme of ['light', 'dark'] as const) {
  for (const tint of [false, true]) {
    test(`${scheme}${tint ? ', Color on' : ''}: more contrast gives 7:1 text and 4.5:1 borders`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme, contrast: 'more' })
      await page.goto(`./?tab=meds${tint ? '&tint=1' : ''}`)
      await page.locator(EYEBROW_TEXT).waitFor()
      expect(await ratio(page, { sel: EYEBROW_TEXT, prop: 'color' })).toBeGreaterThanOrEqual(7)
      expect(await ratio(page, { sel: PILL, prop: 'color' })).toBeGreaterThanOrEqual(7)
      expect(await ratio(page, { sel: INPUT, prop: 'border-top-color' })).toBeGreaterThanOrEqual(
        4.5,
      )
      expect(await ratio(page, { sel: PILL, prop: 'border-top-color' })).toBeGreaterThanOrEqual(4.5)
    })
  }

  test(`${scheme}: Explore panel row rules reach 4.5:1 on the panel`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, contrast: 'more' })
    await page.goto('./?node=food%3Agrapefruit')
    await page.locator('.panel .irow').first().waitFor()
    const on = '.panel'
    expect(
      await ratio(page, { sel: '.panel .irow', prop: 'border-top-color', on }),
    ).toBeGreaterThanOrEqual(4.5)
  })

  test(`${scheme}: colours are the same as before without the request`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, contrast: 'no-preference' })
    await page.goto('./?tab=meds')
    await expect(page.locator(EYEBROW_TEXT)).toHaveCSS('color', MUTED[scheme])
    await expect(page.locator(INPUT).first()).toHaveCSS('border-top-color', MUTED[scheme])
  })
}

test('severity badge inks keep their colours with more contrast', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' })
  await page.goto('./?tab=meds')
  const inks = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement)
    return ['avoid', 'caution', 'monitor', 'minimal'].map((v) =>
      s.getPropertyValue(`--sev-${v}`).trim(),
    )
  })
  expect(inks).toEqual(
    ['avoid', 'caution', 'monitor', 'minimal'].map(
      (v) => (SEVERITY_COLORS as Record<string, string>)[v],
    ),
  )
})
