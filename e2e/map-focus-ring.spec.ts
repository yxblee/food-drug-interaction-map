import { expect, test, type Page } from '@playwright/test'

// The 2D map's focus ring is never hidden (WCAG 2.2 SC 2.4.11), and what the mouse reveals stays
// true when the map redraws under a mouse that is holding still.

test.use({ contextOptions: { reducedMotion: 'reduce' } })

const graph = (page: Page) =>
  page.getByRole('application', { name: 'Map of foods, drugs and mechanisms' })

// A DOM click: the filter changes without the mouse moving or focus leaving the map.
const toggleMechanisms = (page: Page) =>
  page
    .locator('.explore__bar .pill-button', { hasText: 'Mechanisms' })
    .evaluate((b: HTMLElement) => b.click())

async function openMap(page: Page, query: string) {
  await page.goto(`./${query}`)
  await expect(page.locator('svg.graph2d g.node').first()).toBeAttached({ timeout: 20_000 })
  // Let the fit and label pass settle.
  await page.waitForTimeout(800)
}

/**
 * Samples the outline of the active node's shape. `drawn` counts the samples on screen over the
 * map, `crossed` those inside another node's visible label box, and `hidden` those that are not
 * painted in the ring's ink.
 */
async function ring(page: Page) {
  // Labels let the pointer through; here they have to show up in the hit-test stack.
  const style = await page.addStyleTag({
    content: 'svg.graph2d text.label { pointer-events: all }',
  })
  const png = (await page.screenshot()).toString('base64')
  const result = await page.evaluate(async (png) => {
    const img = new Image()
    img.src = `data:image/png;base64,${png}`
    await img.decode()
    const canvas = new OffscreenCanvas(img.width, img.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const rgb = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)]
    // The ink token as sRGB, then the screenshot over it.
    ctx.fillStyle = getComputedStyle(document.querySelector('svg.graph2d')!).getPropertyValue(
      '--ink',
    )
    ctx.fillRect(0, 0, 1, 1)
    const ink = rgb(0, 0)
    ctx.drawImage(img, 0, 0)
    const scale = img.width / innerWidth

    const SAMPLES = 90
    const node = document.querySelector('svg.graph2d g.node.is-active')
    if (!node) return { samples: SAMPLES, drawn: 0, crossed: 0, hidden: 0 }
    const shape = node.querySelector<SVGPathElement>('.shape')!
    const matrix = shape.getScreenCTM()!
    const name = node.getAttribute('aria-label')!.split(': ')[1].toUpperCase()
    let drawn = 0
    let crossed = 0
    let hidden = 0
    for (let i = 0; i < SAMPLES; i++) {
      const p = shape
        .getPointAtLength((shape.getTotalLength() * i) / SAMPLES)
        .matrixTransform(matrix)
      const stack = document.elementsFromPoint(p.x, p.y)
      // Off screen, or under a panel or control laid over the map.
      if (!stack[0]?.closest('svg.graph2d')) continue
      drawn++
      if (stack.some((e) => e.matches('text.label') && e.textContent !== name)) crossed++
      // A small node's thin ring is anti-aliased: the sample counts as painted if the pixel or a
      // neighbour is in the ring's ink. Paint over the ring leaves none of it in reach.
      const [px, py] = [Math.floor(p.x * scale), Math.floor(p.y * scale)]
      const inked = [-1, 0, 1].some((dy) =>
        [-1, 0, 1].some((dx) => rgb(px + dx, py + dy).every((v, c) => Math.abs(v - ink[c]!) <= 48)),
      )
      if (!inked) hidden++
    }
    return { samples: SAMPLES, drawn, crossed, hidden }
  }, png)
  await style.evaluate((s) => (s as Element).remove())
  return result
}

/** Moves the labels over everything, the ring included; returns a function that moves them back. */
async function raiseLabels(page: Page) {
  const undo = await page.locator('svg.graph2d g.labels').evaluateHandle((labels) => {
    const parent = labels.parentNode!
    const next = labels.nextSibling
    parent.appendChild(labels)
    return () => void parent.insertBefore(labels, next)
  })
  return () => undo.evaluate((move) => move())
}

test('no label hides the focus ring of the active node', async ({ page }) => {
  await openMap(page, '?view=2d&node=mechanism:cyp3a4-inhibition')
  await graph(page).focus()
  const seen = new Set<string>()
  let crossedNodes = 0
  let paintable = 0
  for (let i = 0; i < 60 && !(crossedNodes >= 3 && paintable); i++) {
    await page.keyboard.press(i % 12 < 6 ? 'ArrowRight' : 'ArrowDown')
    const id = (await graph(page).getAttribute('aria-activedescendant'))!
    if (seen.has(id)) continue
    seen.add(id)
    const { crossed, hidden } = await ring(page)
    if (!crossed) continue
    crossedNodes++
    expect(hidden, `${id}: ring samples painted over`).toBe(0)
    const lower = await raiseLabels(page)
    // Neighbours only: the node's own label does not count.
    const own = await page.addStyleTag({
      content: 'svg.graph2d text.label.is-active { visibility: hidden !important }',
    })
    paintable += (await ring(page)).hidden
    await own.evaluate((s) => (s as Element).remove())
    await lower()
  }
  // Guards against a vacuous pass: a label box is not paint, so check that on top of the ring some
  // neighbour's letters or halo would cover it.
  expect(crossedNodes).toBeGreaterThan(0)
  expect(paintable).toBeGreaterThan(0)
})

test("the active node's label is drawn above its neighbours'", async ({ page }) => {
  await openMap(page, '?view=2d')
  await graph(page).focus()
  const id = (await graph(page).getAttribute('aria-activedescendant'))!
  const name = (await page.locator(`[id="${id}"]`).getAttribute('aria-label'))!.split(': ')[1]!
  await expect(page.locator('svg.graph2d text.label').last()).toHaveText(name.toUpperCase())
})

test('the focus ring survives a redraw', async ({ page }) => {
  await openMap(page, '?view=2d&node=food:grapefruit')
  await graph(page).focus()
  const id = await graph(page).getAttribute('aria-activedescendant')
  const nodes = await page.locator('svg.graph2d g.node').count()
  await toggleMechanisms(page)
  await expect(page.locator('svg.graph2d g.node')).not.toHaveCount(nodes)
  await expect(graph(page)).toBeFocused()
  await expect(page.locator(`[id="${id}"]`)).toHaveClass(/is-active/)
  await page.waitForTimeout(800)
  const { samples, drawn, hidden } = await ring(page)
  // All of it over the map: none under the bar's controls, the panel or off screen.
  expect(drawn).toBe(samples)
  expect(hidden).toBe(0)
})

test('the map outlines itself when a redraw removes the active node', async ({ page }) => {
  await openMap(page, '?view=2d&node=mechanism:cyp3a4-inhibition')
  await graph(page).focus()
  await expect(graph(page)).toHaveCSS('outline-style', 'none')
  await toggleMechanisms(page)
  await expect(page.locator('svg.graph2d g.node--mechanism')).toHaveCount(0)
  await expect(graph(page)).toBeFocused()
  await expect(graph(page)).toHaveCSS('outline-style', 'solid')
  // Redrawn with the node again, the ring takes over.
  await toggleMechanisms(page)
  await expect(page.locator('svg.graph2d g.node.is-active')).toHaveCount(1)
  await expect(graph(page)).toHaveCSS('outline-style', 'none')
})

// Passes without any renderer code of its own: the browser sends pointerenter to a shape redrawn
// under a still mouse. Pinned here because the label the mouse reveals depends on it.
test('the hover label follows a redraw under a still mouse', async ({ page }) => {
  // Each redraw waits for the map to settle.
  test.setTimeout(120_000)
  await openMap(page, '?view=2d')
  const redraw = async () => {
    await toggleMechanisms(page)
    await page.waitForTimeout(600)
  }
  // Screen centres of shapes with nothing else over them.
  const spots = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('svg.graph2d g.node:not(.node--group)')].flatMap((n) => {
        const r = n.querySelector('.shape')!.getBoundingClientRect()
        const x = r.x + r.width / 2
        const y = r.y + r.height / 2
        return document.elementFromPoint(x, y)?.parentElement === n ? [{ x, y }] : []
      }),
    )
  // The node whose shape is under the mouse, and the labels the mouse reveals.
  const hover = (at: { x: number; y: number }) =>
    page.evaluate(({ x, y }) => {
      const node = document.elementFromPoint(x, y)?.closest('svg.graph2d g.node')
      return {
        under: node?.getAttribute('aria-label')?.split(': ')[1]?.toUpperCase() ?? null,
        shown: [...document.querySelectorAll('svg.graph2d text.label.is-shape-hover')].map(
          (t) => t.textContent,
        ),
      }
    }, at)
  // The node under the mouse, once its label alone is revealed.
  const revealed = async (at: { x: number; y: number }) => {
    let under: string | null = null
    await expect(async () => {
      const state = await hover(at)
      under = state.under
      expect(state.shown).toEqual(under ? [under] : [])
    }).toPass({ timeout: 5_000 })
    return under
  }

  // Nodes a redraw took from under the mouse, and nodes it brought there. Every redraw lays the map
  // out afresh, so the test does not guess where shapes will be: the mouse stays still while
  // redraws keep changing what is under it, and otherwise moves onto the next shape nearest the
  // middle of the others, where a redraw is most likely to put a different shape. It goes on until
  // both have happened, whatever the Dataset's size. Each redraw takes about a second.
  let left = 0
  let arrived = 0
  let before: string | null = null
  let still = { x: 0, y: 0 }
  let changed = false
  for (let i = 0; i < 60 && !(left && arrived); i++) {
    if (!before || !changed) {
      const all = await spots()
      expect(all.length).toBeGreaterThan(0)
      const mid = {
        x: all.reduce((sum, p) => sum + p.x, 0) / all.length,
        y: all.reduce((sum, p) => sum + p.y, 0) / all.length,
      }
      const dist = (p: { x: number; y: number }) => Math.hypot(p.x - mid.x, p.y - mid.y)
      const closest = [...all].sort((a, b) => dist(a) - dist(b))
      still = closest[i % closest.length]!
      await page.mouse.move(still.x, still.y)
      before = await revealed(still)
    }
    await redraw()
    const after = await revealed(still)
    if (before && before !== after) left++
    if (after && after !== before) arrived++
    changed = after !== before
    before = after
  }
  // Guards against a vacuous pass: both happened.
  expect(left).toBeGreaterThan(0)
  expect(arrived).toBeGreaterThan(0)
  // Off the map, nothing stays revealed.
  await page.mouse.move(0, 0)
  await expect(page.locator('svg.graph2d text.label.is-shape-hover')).toHaveCount(0)
})
