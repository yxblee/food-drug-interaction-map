import { expect, test } from '@playwright/test'

// #70: the 3D map (desktop only; phones get 2D). Asked for in the URL: software WebGL, as here,
// opens 2D by default (map-default.spec.ts).
test.beforeEach(({}, info) => {
  test.skip(info.project.name === 'mobile', '3D is desktop only')
})

test('the view control is two pills with aria-pressed', async ({ page }) => {
  await page.goto('./?view=3d')
  const d2 = page.getByRole('button', { name: '2D', exact: true })
  const d3 = page.getByRole('button', { name: '3D', exact: true })
  await expect(d3).toHaveAttribute('aria-pressed', 'true')
  await expect(d2).toHaveAttribute('aria-pressed', 'false')
  await d2.click()
  await expect(page.locator('svg.graph2d')).toBeVisible()
  await expect(d2).toHaveAttribute('aria-pressed', 'true')
  await expect(d3).toHaveAttribute('aria-pressed', 'false')
  await d3.click()
  await expect(page.locator('.graph3d canvas')).toBeVisible()
})

test('the 3D canvas matches its host, also after a resize', async ({ page }) => {
  test.slow() // five 3D mounts or resizes, each slow on software WebGL, checked by four fitsHost waits
  await page.goto('./?view=3d')
  const canvas = page.locator('.graph3d canvas')
  await expect(canvas).toBeVisible()
  const sizes = () =>
    page.evaluate(() => {
      const el = document.querySelector('.graph3d canvas')
      // The 3D map is rebuilt asynchronously after a tab switch. Return null so the poll retries:
      // a throw would fail it at once.
      if (!el) return null
      const host = el.closest('.graph3d')!.getBoundingClientRect()
      const c = el.getBoundingClientRect()
      return { dw: Math.round(c.width - host.width), dh: Math.round(c.height - host.height) }
    })
  // Mounting 3D on software WebGL can block the page past the 5 s default under load.
  const fitsHost = () => expect.poll(sizes, { timeout: 20_000 }).toEqual({ dw: 0, dh: 0 })
  await fitsHost()
  await page.setViewportSize({ width: 1000, height: 600 })
  await fitsHost()
  // Coming back from another tab or from 2D must not leave a stale size either.
  await page.getByRole('tab', { name: 'My meds' }).click()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('tab', { name: 'Explore' }).click()
  await fitsHost()
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await expect(canvas).toBeVisible()
  await fitsHost()
})

test('keyboard focus: an outline on the map, a ring on the active node', async ({ page }) => {
  await page.goto('./?view=3d')
  const host = page.locator('.graph-host')
  await expect(page.locator('.graph3d canvas')).toBeVisible()
  await host.focus()
  await expect(host).toHaveAttribute('data-active', '')
  // With a node active the ring carries focus; the host outline is for when none is.
  await host.evaluate((el) => el.removeAttribute('data-active'))
  const outline = await host.evaluate((el) => {
    const s = getComputedStyle(el)
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }
  })
  expect(outline.style).not.toBe('none')
  expect(outline.width).toBeGreaterThanOrEqual(2)
})
