import { expect, test, type Page } from '@playwright/test'

// #267: the 3D map draws only when something changes. Counts WebGL draw calls without running
// them: only the count matters here, and rasterising on the CPU just slows the test.
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '3D is desktop only')
  await page.addInitScript(() => {
    const w = window as unknown as { draws: number }
    w.draws = 0
    const gl = WebGL2RenderingContext.prototype
    for (const name of [
      'drawArrays',
      'drawElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
    ] as const)
      gl[name] = () => void w.draws++
  })
})

const draws = (page: Page) => page.evaluate(() => (window as unknown as { draws: number }).draws)
const drawsOver = async (page: Page, ms: number) => {
  const before = await draws(page)
  await page.waitForTimeout(ms)
  return (await draws(page)) - before
}
// No draw call for a whole second.
const settled = (page: Page) =>
  expect.poll(() => drawsOver(page, 1000), { timeout: 15_000, intervals: [100] }).toBe(0)

async function open(page: Page, query = '') {
  await page.goto(`./?view=3d${query}`)
  await expect(page.locator('.graph3d canvas')).toBeVisible()
  await expect.poll(() => draws(page)).toBeGreaterThan(0)
  await settled(page)
}

async function redraws(page: Page, act: () => Promise<unknown>) {
  const before = await draws(page)
  await act()
  await expect.poll(() => draws(page)).toBeGreaterThan(before)
  await settled(page)
}

// A spot on the canvas clear of the overlaid controls.
async function middle(page: Page) {
  const box = (await page.locator('.graph3d canvas').boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('an idle 3D map draws nothing', async ({ page }) => {
    await open(page)
    expect(await drawsOver(page, 2000)).toBe(0)
  })

  test('hovering a node highlights it, redraws, then settles', async ({ page }) => {
    await open(page, '&node=food:grapefruit')
    const { x, y } = await middle(page)
    const host = page.locator('.graph3d')
    // Sweep around the middle, where the selection is framed, until the pointer is on a node.
    let found = false
    await redraws(page, async () => {
      for (let dy = -150; dy <= 150; dy += 30)
        for (let dx = -300; dx <= 100; dx += 30) {
          await page.mouse.move(x + dx, y + dy)
          await page.waitForTimeout(60) // the library raycasts every 50ms
          // Only the hover handler sets this cursor.
          found = (await host.evaluate((el) => el.style.cursor)) === 'pointer'
          if (found) return
        }
    })
    expect(found).toBe(true)
  })

  test('orbit drag, wheel zoom, pointer move and resize redraw, then settle', async ({ page }) => {
    await open(page)
    const { x, y } = await middle(page)
    await redraws(page, () => page.mouse.move(x, y))
    await redraws(page, async () => {
      await page.mouse.down()
      await page.mouse.move(x + 120, y + 40, { steps: 5 })
      await page.mouse.up()
    })
    await redraws(page, () => page.mouse.wheel(0, 200))
    await redraws(page, () => page.setViewportSize({ width: 1000, height: 700 }))
  })

  test('keyboard navigation and selecting a node redraw, then settle', async ({ page }) => {
    await open(page)
    await redraws(page, () => page.locator('.graph-host').focus())
    await redraws(page, () => page.keyboard.press('ArrowRight'))
    await redraws(page, () => page.keyboard.press('Enter'))
    await expect(page.locator('.panel')).toBeVisible()
  })

  test('the Severity filter and the Color toggle redraw, then settle', async ({ page }) => {
    await open(page, '&node=food:grapefruit')
    await redraws(page, () => page.getByRole('button', { name: 'Minimal', exact: true }).click())
    await redraws(page, () => page.getByRole('button', { name: 'Color', exact: true }).click())
  })
})

test('with motion, rotation winds down when left alone and input restarts it', async ({ page }) => {
  await open(page)
  expect(await drawsOver(page, 2000)).toBe(0)
  const { x, y } = await middle(page)
  await redraws(page, () => page.mouse.move(x, y))
})

test('with motion, the map rests again after selecting a node', async ({ page }) => {
  await open(page)
  await page.locator('.graph-host').focus()
  await page.keyboard.press('ArrowRight')
  await redraws(page, () => page.keyboard.press('Enter'))
  await expect(page.locator('.panel')).toBeVisible()
})
