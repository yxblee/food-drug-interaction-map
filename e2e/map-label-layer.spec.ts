import { expect, test, type Page } from '@playwright/test'
import { waitForRouteHandlersAtTeardown } from './route-teardown.ts'

waitForRouteHandlersAtTeardown()

// A node's shape must never be painted over a visible 2D label, its own or another node's.

test.use({ contextOptions: { reducedMotion: 'reduce' } })

async function openMap(page: Page, query: string) {
  await page.goto(`./${query}`)
  await expect(page.locator('svg.graph2d g.node').first()).toBeAttached({ timeout: 20_000 })
  // Let the fit and label pass settle.
  await page.waitForTimeout(800)
}

const label = (page: Page, name: string) =>
  page.locator('svg.graph2d text.label').getByText(name.toUpperCase(), { exact: true })

for (const query of ['?view=2d', '?view=2d&node=food:grapefruit']) {
  test(`no node shape is painted over a visible label (${query})`, async ({ page }) => {
    // Narrow enough that shapes and labels crowd each other, on every project.
    await page.setViewportSize({ width: 360, height: 740 })
    await openMap(page, query)
    // Labels let the pointer through; here they have to show up in the hit-test stack.
    await page.addStyleTag({ content: 'svg.graph2d text.label { pointer-events: all }' })
    const { covered, crossings } = await page.evaluate(() => {
      const shapes = 'svg.graph2d :is(.shape, .shape-ring)'
      const covered = new Set<string>()
      let crossings = 0
      for (const text of document.querySelectorAll('svg.graph2d text.label')) {
        const style = getComputedStyle(text)
        if (style.display === 'none' || style.visibility === 'hidden') continue
        const r = text.getBoundingClientRect()
        for (let x = r.left; x < r.right; x += 2)
          for (let y = r.top; y < r.bottom; y += 2) {
            // Topmost first, and only what is painted at this point.
            const stack = document.elementsFromPoint(x, y)
            const at = stack.indexOf(text)
            const shape = stack.findIndex((e) => e.matches(shapes))
            if (at < 0 || shape < 0) continue
            crossings++
            if (shape < at) covered.add(text.textContent ?? '')
          }
      }
      return { covered: [...covered], crossings }
    })
    // Guards against a vacuous pass: some label and shape do share pixels.
    expect(crossings).toBeGreaterThan(0)
    expect(covered).toEqual([])
  })
}

test('hover and keyboard focus show a label at rest', async ({ page }) => {
  await openMap(page, '?view=2d')
  // A node with no label at rest, with nothing else over its shape's centre.
  const name = await page.evaluate(() => {
    for (const node of document.querySelectorAll('svg.graph2d g.node:not(.node--group)')) {
      const r = node.querySelector('.shape')!.getBoundingClientRect()
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      if (top?.parentElement === node) return node.getAttribute('aria-label')!.split(': ')[1]
    }
    return ''
  })
  await expect(label(page, name)).toBeHidden()
  // Touch never triggers hover (DESIGN.md).
  const node = page.locator(`svg.graph2d g.node[aria-label$=": ${name}"]`)
  await node.dispatchEvent('pointerenter', { pointerType: 'touch' })
  await expect(label(page, name)).toBeHidden()
  await node.locator('.shape').hover()
  await expect(label(page, name)).toBeVisible()
  await page.mouse.move(0, 0)
  await expect(label(page, name)).toBeHidden()

  const unlabelled = await page
    .locator('svg.graph2d g.node:not(.is-labelled)')
    .evaluateAll((all) => all.map((n) => n.id))
  const graph = page.getByRole('application', { name: 'Map of foods, drugs and mechanisms' })
  await graph.focus()
  // Arrow on until the active node is one with no label at rest.
  let id = ''
  await expect(async () => {
    await page.keyboard.press('ArrowRight')
    id = (await graph.getAttribute('aria-activedescendant'))!
    expect(unlabelled).toContain(id)
  }).toPass({ intervals: [0] })
  const active = await page.locator(`[id="${id}"]`).getAttribute('aria-label')
  await expect(label(page, active!.split(': ')[1])).toBeVisible()
})

test('labels of nodes outside the selection stay dimmed', async ({ page }) => {
  await openMap(page, '?view=2d&node=food:grapefruit')
  const opacities = await page.evaluate(() => {
    const dim = new Set(
      [...document.querySelectorAll('svg.graph2d g.node.is-dim')].map((n) =>
        n.getAttribute('aria-label')!.split(': ')[1].toUpperCase(),
      ),
    )
    return [...document.querySelectorAll('svg.graph2d text.label')]
      .filter((t) => dim.has(t.textContent ?? ''))
      .map((t) => {
        let o = 1
        for (let e: Element | null = t; e; e = e.parentElement)
          o *= Number(getComputedStyle(e).opacity)
        return o
      })
  })
  expect(opacities.length).toBeGreaterThan(0)
  expect([...new Set(opacities)]).toEqual([0.15])
})

test('drawn labels add nothing to the accessibility tree', async ({ page }) => {
  await openMap(page, '?view=2d')
  // Each node is already a button named for it; a label outside one would read as stray text.
  const loose = await page
    .locator('svg.graph2d text.label')
    .evaluateAll((all) =>
      all
        .filter((t) => !t.closest('[aria-hidden="true"], g.node[aria-label]'))
        .map((t) => t.textContent),
    )
  expect(loose).toEqual([])
})
