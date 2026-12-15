import { expect, test } from '@playwright/test'

test('search, select and share a food', async ({ page }, info) => {
  await page.goto('./?view=3d')
  const search = page.getByLabel('Search drugs, foods and mechanisms')
  await search.fill('grapefruit')
  await expect(page.getByText(/\d+ match/)).toBeVisible()
  await search.press('Enter')

  const panel = page.getByRole('complementary')
  await expect(panel.getByRole('heading', { name: 'Grapefruit', exact: true })).toBeVisible()
  const avoid = panel.locator('section.panel__sev', { has: page.locator('#sev-avoid') })
  await expect(avoid.locator('li.irow', { hasText: 'Simvastatin' })).toBeVisible()
  await expect(page).toHaveURL(/node=food%3Agrapefruit/)

  await page.reload()
  await expect(
    page.getByRole('complementary').getByRole('heading', { name: 'Grapefruit', exact: true }),
  ).toBeVisible()

  if (info.project.name === 'mobile') {
    await expect(page.locator('svg.graph2d')).toBeVisible()
    await expect(page.getByRole('button', { name: /^(2D|3D)$/ })).toHaveCount(0)
  } else {
    await expect(page.locator('.graph3d canvas')).toBeVisible()
  }
})

test('search selections are history entries', async ({ page }) => {
  await page.goto('./')
  const search = page.getByLabel('Search drugs, foods and mechanisms')
  await search.fill('grapefruit')
  await search.press('Enter')
  await expect(page).toHaveURL(/node=food%3Agrapefruit/)
  await page.goBack()
  await expect(page).not.toHaveURL(/node=/)
})

test('stale node links clear themselves', async ({ page }) => {
  await page.goto('./?node=drug:no-such-drug')
  await expect(page.locator('.notice')).toContainText('no longer in the dataset')
  await expect(page).not.toHaveURL(/node=/)
})

test('explore controls keep the 16px gutter and a readable search field', async ({ page }) => {
  await page.goto('./')
  const mechanisms = page.getByRole('button', { name: 'Mechanisms' })
  expect((await mechanisms.boundingBox())!.x).toBeGreaterThanOrEqual(16)

  const search = page.getByLabel('Search drugs, foods and mechanisms')
  const [border, placeholder, label] = await search.evaluate((el) => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--btn-label)'
    document.body.append(probe)
    const l = getComputedStyle(probe).color
    probe.remove()
    return [getComputedStyle(el).borderTopColor, getComputedStyle(el, '::placeholder').color, l]
  })
  expect(border).toContain('0.26') // hairline --btn-border, frosted by the shared recipe
  expect(placeholder).toBe(label) // muted is under 4.5:1 on the frost over the map (#227)
})

test('a first visit explains the map and suggests where to start', async ({ page }) => {
  await page.goto('./')
  await page.getByText('How to read the map').click()
  const legend = page.locator('.legend')
  for (const term of ['Drug', 'Food', 'Mechanism', 'Avoid', 'Minimal', 'Color']) {
    await expect(legend).toContainText(term)
  }

  await page.getByRole('button', { name: 'Try grapefruit' }).click()
  await expect(
    page.getByRole('complementary').getByRole('heading', { name: 'Grapefruit', exact: true }),
  ).toBeVisible()
  await expect(page).toHaveURL(/node=food%3Agrapefruit/)
  await expect(page.getByRole('button', { name: 'Try grapefruit' })).toHaveCount(0)
})

test('links carry severity ink before anything is selected', async ({ page }, info) => {
  await page.goto('./')
  if (info.project.name !== 'mobile') await page.getByRole('button', { name: '2D' }).click()
  const avoidLink = page.locator('svg.graph2d .link.sev-avoid').first()
  await expect(avoidLink).toBeAttached()
  await expect(avoidLink).toHaveCSS('stroke', 'rgb(122, 42, 28)')
})

test('links are visible at rest in 2D', async ({ page }, info) => {
  await page.goto('./')
  if (info.project.name !== 'mobile') await page.getByRole('button', { name: '2D' }).click()
  const opacity = async (sel: string) =>
    Number(
      await page
        .locator(sel)
        .first()
        .evaluate((e) => getComputedStyle(e).opacity),
    )
  expect(await opacity('svg.graph2d .link.sev-avoid')).toBeGreaterThanOrEqual(0.7)
  expect(await opacity('svg.graph2d .link--member')).toBeGreaterThanOrEqual(0.55)
})

test('hovering a 2D node lifts its links and leaves unrelated ones alone', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'mobile', 'hover is mouse-only')
  await page.goto('./')
  await page.getByRole('button', { name: '2D' }).click()
  const node = page.getByRole('button', { name: 'Food: Grapefruit' })
  await expect(node).toBeAttached()
  const width = (l: ReturnType<typeof page.locator>) =>
    l.evaluate((e) => getComputedStyle(e).strokeWidth)
  const key = await node.evaluate((e) => e.id)
  const lines = page.locator('svg.graph2d .link')
  // Pick one link touching grapefruit and one that does not, by endpoint position.
  const pick = async (touching: boolean) => {
    const idx = await page.evaluate(
      ([id, touching]) => {
        const n = document.getElementById(id as string)!.getBoundingClientRect()
        const cx = n.x + n.width / 2
        const cy = n.y + n.height / 2
        const ls = [...document.querySelectorAll('svg.graph2d .link')]
        return ls.findIndex((l) => {
          const r = l.getBoundingClientRect()
          const near = (x: number, y: number) => Math.hypot(x - cx, y - cy) < 4
          const x1 = +l.getAttribute('x1')!
          const hit = [
            [r.left, r.top],
            [r.right, r.bottom],
            [r.left, r.bottom],
            [r.right, r.top],
          ].some(([x, y]) => near(x!, y!))
          return x1 === x1 && hit === touching
        })
      },
      [key, touching] as const,
    )
    return lines.nth(idx)
  }
  const mine = await pick(true)
  const other = await pick(false)
  const before = [await width(mine), await width(other)]
  await node.hover()
  await expect(mine).toHaveClass(/is-hover/)
  await expect(other).not.toHaveClass(/is-hover/)
  expect(await width(mine)).not.toBe(before[0])
  expect(await width(other)).toBe(before[1])
  await page.mouse.move(0, 0)
  await expect(mine).not.toHaveClass(/is-hover/)
})

test('keyboard users reach search before any graph node', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('.graph-host')).toBeAttached()
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    const where = await page.evaluate(() => {
      const el = document.activeElement
      if (el?.closest('.graph-host')) return 'graph'
      return el?.getAttribute('aria-label') === 'Search drugs, foods and mechanisms' ? 'search' : ''
    })
    expect(where).not.toBe('graph')
    if (where === 'search') return
  }
  throw new Error('search not reached within 12 tabs')
})

test('picking a search result closes the list until you type again', async ({ page }) => {
  await page.goto('./')
  const search = page.getByLabel('Search drugs, foods and mechanisms')
  await search.fill('grapefruit')
  const results = page.locator('.search__results')
  await results
    .getByRole('option', { name: /Grapefruit$/ })
    .first()
    .click()
  await expect(page.getByRole('complementary')).toBeVisible()
  await expect(results).toBeHidden()

  await search.fill('grape')
  await expect(results).toBeVisible()
})

test('a search with no match suggests a next step and says absence is not safety', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByLabel('Search drugs, foods and mechanisms').fill('Eliquis')
  await expect(page.getByText('0 matches')).toBeVisible()
  await expect(page.getByText('Check the spelling or try the generic name.')).toBeVisible()
  await expect(page.getByText("doesn't mean a combination is safe")).toBeVisible()
})

// Screen-space box of the nodes currently in focus, and the canvas area the bar and panel leave free.
async function framing(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const host = document.querySelector('.graph-host')!.getBoundingClientRect()
    const panel = document.querySelector('.panel')?.getBoundingClientRect()
    const wide = !panel || panel.width < host.width * 0.9
    const bar = document.querySelector('.explore__bar')!.getBoundingClientRect()
    const free = {
      left: host.left,
      top: panel ? Math.max(host.top, bar.bottom) : host.top,
      right: panel && wide ? panel.left : host.right,
      bottom: panel && !wide ? panel.top : host.bottom,
    }
    const boxes = [...document.querySelectorAll('svg.graph2d g.node:not(.is-dim)')].map((n) =>
      n.querySelector('.shape')!.getBoundingClientRect(),
    )
    const box = {
      left: Math.min(...boxes.map((b) => b.left)),
      top: Math.min(...boxes.map((b) => b.top)),
      right: Math.max(...boxes.map((b) => b.right)),
      bottom: Math.max(...boxes.map((b) => b.bottom)),
    }
    return { free, box, count: boxes.length }
  })
}

async function expectFramed(page: import('@playwright/test').Page, minCount: number) {
  await expect
    .poll(
      async () => {
        const { free, box, count } = await framing(page)
        const inside =
          box.left >= free.left &&
          box.top >= free.top &&
          box.right <= free.right &&
          box.bottom <= free.bottom
        const share = Math.max(
          (box.right - box.left) / (free.right - free.left),
          (box.bottom - box.top) / (free.bottom - free.top),
        )
        return inside && share >= 0.5 && count >= minCount
      },
      { timeout: 15_000 },
    )
    .toBe(true)
}

test('selecting a food frames it and its neighbours beside the panel', async ({ page }, info) => {
  await page.goto('./')
  if (info.project.name !== 'mobile') await page.getByRole('button', { name: '2D' }).click()
  await page.getByRole('button', { name: 'Try grapefruit' }).click()
  await expect(page.getByRole('complementary')).toBeVisible()
  await expectFramed(page, 2)
})

test('See on map frames the filtered medicines', async ({ page }, info) => {
  await page.goto('./')
  await page.getByRole('tab', { name: 'My meds' }).click()
  const input = page.getByLabel('Add a medication')
  await input.fill('warfarin')
  await input.press('Enter')
  await page.getByRole('button', { name: /See on map/ }).click()
  if (info.project.name !== 'mobile') await page.getByRole('button', { name: '2D' }).click()
  await expect(page.getByRole('button', { name: /Showing your meds/ })).toBeVisible()
  await expectFramed(page, 2)
})

test('the legend closes when the panel opens and can be reopened', async ({ page }, info) => {
  await page.goto('./')
  const legend = page.locator('.legend')
  await legend.getByText('How to read the map').click()
  await expect(legend).toHaveJSProperty('open', true)
  await page.getByRole('button', { name: 'Try grapefruit' }).click()
  await expect(page.getByRole('complementary')).toBeVisible()
  await expect(legend).toHaveJSProperty('open', false)
  if (info.project.name === 'mobile') return // the panel covers the legend there
  await legend.getByText('How to read the map').click()
  await expect(legend).toHaveJSProperty('open', true)
})

// Names of the 2D labels that are actually drawn (display: none removes them).
const shownLabels = (page: import('@playwright/test').Page, sel: string) =>
  page.evaluate(
    (s) =>
      [...document.querySelectorAll(`svg.graph2d text.label${s}`)]
        .filter((l) => getComputedStyle(l).display !== 'none')
        .map((l) => l.textContent),
    sel,
  )

test('2D labels show for groups at rest and for the selection with its neighbours', async ({
  page,
}, info) => {
  await page.goto('./')
  if (info.project.name !== 'mobile') await page.getByRole('button', { name: '2D' }).click()
  await expect(page.locator('svg.graph2d g.node').first()).toBeAttached()
  await expect.poll(() => shownLabels(page, '.label--group')).not.toHaveLength(0)
  expect(await shownLabels(page, ':not(.label--group)')).toHaveLength(0)
  // Names stay in the accessible names.
  await expect(page.getByRole('button', { name: 'Food: Grapefruit' })).toBeAttached()

  await page.getByRole('button', { name: 'Try grapefruit' }).click()
  await expect.poll(() => shownLabels(page, ':not(.label--group)')).toContain('GRAPEFRUIT')
  expect(await shownLabels(page, ':not(.label--group)')).toContain('SIMVASTATIN')
})

test('the mobile panel leaves room for the framed selection', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile')
  await page.goto('./')
  await page.getByRole('button', { name: 'Try grapefruit' }).click()
  const panel = page.getByRole('complementary')
  await expect(panel).toBeVisible()
  const h = await panel.evaluate((p) => p.getBoundingClientRect().height / innerHeight)
  expect(h).toBeLessThanOrEqual(0.6)
})

test('the grapefruit hint is hidden while showing your meds', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Try grapefruit' })).toBeVisible()
  await page.getByRole('tab', { name: 'My meds' }).click()
  const input = page.getByLabel('Add a medication')
  await input.fill('warfarin')
  await input.press('Enter')
  await page.getByRole('button', { name: /See on map/ }).click()
  await expect(page.getByRole('button', { name: /Showing your meds/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try grapefruit' })).toHaveCount(0)
})

test('the 2D graph is one tab stop; arrows move the active node and Enter opens it', async ({
  page,
}, info) => {
  await page.goto('./')
  if (info.project.name !== 'mobile') await page.getByRole('button', { name: '2D' }).click()
  const graph = page.getByRole('application', { name: 'Map of foods, drugs and mechanisms' })
  await expect(page.locator('svg.graph2d g.node').first()).toBeAttached()
  await expect(page.locator('svg.graph2d [tabindex]')).toHaveCount(0)

  // Tabbing in lands on the graph once, and the next Tab leaves it.
  await graph.focus()
  await page.keyboard.press('Tab')
  expect(await graph.evaluate((el) => el.contains(document.activeElement))).toBe(false)
  await page.keyboard.press('Shift+Tab')
  await expect(graph).toBeFocused()

  const active = () => graph.getAttribute('aria-activedescendant')
  await expect.poll(active).toBeTruthy()
  const first = await active()
  await expect(page.locator(`[id="${first}"]`)).toHaveClass(/is-active/)
  await expect
    .poll(async () => {
      for (const k of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
        await page.keyboard.press(k)
        if ((await active()) !== first) break
      }
      return active()
    })
    .not.toBe(first)

  const name = await page.locator(`[id="${await active()}"]`).getAttribute('aria-label')
  await page.keyboard.press('Enter')
  const panel = page.locator('.panel')
  await expect(panel).toBeVisible()
  await expect(panel).toContainText(name!.replace(/^[^:]+: /, ''))
})

test('keys handled by the map leave the open side panel alone', async ({ page }) => {
  await page.goto('./?view=2d&node=food%3Agrapefruit')
  const graph = page.getByRole('application', { name: 'Map of foods, drugs and mechanisms' })
  const panel = page.getByRole('complementary', { name: 'Grapefruit', exact: true })
  await expect(panel).toBeVisible()
  await expect(page.locator('svg.graph2d g.node').first()).toBeAttached()

  await graph.focus()
  const active = () => graph.getAttribute('aria-activedescendant')
  await expect.poll(active).toBeTruthy()
  // Enter and Space select the active node. It starts on grapefruit, so the URL must not move.
  await expect(graph).toHaveAttribute('aria-activedescendant', 'g2d-food_grapefruit')
  for (const key of ['Enter', ' ']) {
    await page.keyboard.press(key)
    await expect(page).toHaveURL(/node=food%3Agrapefruit/)
    await expect(panel).toBeVisible()
  }
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'End', 'Home']) {
    const before = await active()
    await page.keyboard.press(key)
    await expect.poll(active).not.toBe(before)
    await expect(page).toHaveURL(/node=food%3Agrapefruit/)
    await expect(panel).toBeVisible()
  }

  // One Escape, one step: the first leaves the map, the next closes the panel.
  await page.keyboard.press('Escape')
  await expect(graph).not.toBeFocused()
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})

test('the 3D graph is one tab stop with arrow and Enter navigation', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '3D is desktop only')
  await page.goto('./?view=3d')
  const graph = page.getByRole('application', { name: 'Map of foods, drugs and mechanisms' })
  await expect(page.locator('.graph3d canvas')).toBeAttached()
  await graph.focus()
  await expect(
    page.getByRole('status').filter({ hasText: /^(Food|Drug|Mechanism): / }),
  ).toHaveCount(1)
  const heard = page.getByRole('status').filter({ hasText: /^(Food|Drug|Mechanism): / })
  const first = await heard.textContent()
  await expect
    .poll(async () => {
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowDown')
      return heard.textContent()
    })
    .not.toBe(first)
  const name = (await heard.textContent())!.replace(/^[^:]+: /, '')
  await page.keyboard.press('Enter')
  await expect(page.locator('.panel')).toContainText(name)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Tab')
  expect(await graph.evaluate((el) => el.contains(document.activeElement))).toBe(false)
})

test('severity badges are named by the Severity word only', async ({ page }, info) => {
  await page.goto('./')
  if (info.project.name !== 'mobile') await page.getByRole('button', { name: '2D' }).click()
  await page.getByLabel('Search drugs, foods and mechanisms').fill('grapefruit')
  await page.getByLabel('Search drugs, foods and mechanisms').press('Enter')
  const badges = page.locator('.panel .badge')
  await expect(badges.first()).toBeVisible()
  const names = await badges.evaluateAll((els) => els.map((e) => e.textContent?.trim()))
  expect(names.every((n) => ['Avoid', 'Caution', 'Monitor', 'Minimal'].includes(n!))).toBe(true)
  expect(await badges.evaluateAll((els) => els.every((e) => !e.hasAttribute('title')))).toBe(true)
})

test('the panel groups Interactions by Severity and states shared lines once', async ({ page }) => {
  await page.goto('./')
  const search = page.getByLabel('Search drugs, foods and mechanisms')
  await search.fill('grapefruit')
  await search.press('Enter')
  const panel = page.getByRole('complementary')
  const headings = panel.getByRole('heading', { level: 3 })
  await expect(headings.first()).toBeVisible()
  const order = ['Avoid', 'Caution', 'Monitor', 'Minimal']
  const names = (await headings.allTextContents()).map((t) => t.trim().split(' ')[0])
  expect(names.length).toBeGreaterThan(0)
  expect(names).toEqual(order.filter((w) => names.includes(w)))
  await expect(panel.getByText('Serious interaction.')).toHaveCount(1)
  await expect(
    panel
      .locator('section.panel__sev', { has: page.locator('#sev-avoid') })
      .getByText('Serious interaction.'),
  ).toHaveCount(1)
  await expect(panel).not.toContainText(/\d+ \/ \d+/)
})

test('Prev and Next are named by the kind being browsed', async ({ page }) => {
  await page.goto('./')
  const search = page.getByLabel('Search drugs, foods and mechanisms')
  await search.fill('grapefruit')
  await search.press('Enter')
  const panel = page.getByRole('complementary')
  await expect(panel.getByRole('button', { name: /Previous food/ })).toBeVisible()
  await expect(panel.getByRole('button', { name: /Next food/ })).toBeVisible()
})

test('every pill button is at least 44px tall and the panel close is 44x44', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Try grapefruit' }).click()
  await expect(page.getByRole('button', { name: 'Close panel' })).toBeVisible()
  const boxes = await page
    .locator('.pill-button:visible')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))
  expect(boxes.length).toBeGreaterThan(4)
  for (const b of boxes) expect(Math.round(b.height)).toBeGreaterThanOrEqual(44)
  const close = await page.getByRole('button', { name: 'Close panel' }).boundingBox()
  expect(Math.round(close!.width)).toBe(44)
  expect(Math.round(close!.height)).toBe(44)
})

test('the panel stops above the footer, which stays clickable and visible', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Try grapefruit' }).click()
  await expect(page.getByRole('complementary')).toBeVisible()
  const r = await page.evaluate(() => {
    const f = document.querySelector('footer')!.getBoundingClientRect()
    const p = document.querySelector('.panel')!.getBoundingClientRect()
    const y = f.top + f.height / 2
    const hit = (x: number) => !!document.elementFromPoint(x, y)?.closest('footer')
    return {
      gap: f.top - p.bottom,
      hits: [f.left + 4, f.left + f.width / 2, f.right - 4].map(hit),
      visible: f.bottom <= innerHeight + 0.5,
    }
  })
  expect(r.gap).toBeGreaterThanOrEqual(-0.5)
  expect(r.hits).toEqual([true, true, true])
  expect(r.visible).toBe(true)
})

test('Explore panel Severity meaning is sentence-case body text', async ({ page }) => {
  await page.goto('./')
  const search = page.getByLabel('Search drugs, foods and mechanisms')
  await search.fill('grapefruit')
  await search.press('Enter')
  const meaning = page.getByRole('complementary').locator('.sev-meaning').first()
  await expect(meaning).toBeVisible()
  const m = await meaning.evaluate((el) => {
    const cs = getComputedStyle(el)
    return {
      size: parseFloat(cs.fontSize),
      ratio: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize),
      transform: cs.textTransform,
    }
  })
  expect(m.size).toBeGreaterThanOrEqual(15)
  expect(m.ratio).toBeGreaterThanOrEqual(1.4)
  expect(m.transform).toBe('none')
})

test('Explore search is a combobox: arrows move, Enter picks, Escape closes', async ({ page }) => {
  await page.goto('./')
  const search = page.getByLabel('Search drugs, foods and mechanisms')
  await expect(search).toHaveAttribute('role', 'combobox')
  await expect(search).toHaveAttribute('aria-expanded', 'false')
  await search.fill('grape')
  await expect(search).toHaveAttribute('aria-expanded', 'true')
  const options = page.getByRole('listbox').getByRole('option')
  expect(await options.count()).toBeGreaterThan(1)
  await expect(options.first()).toHaveAttribute('aria-selected', 'true')
  await search.press('ArrowDown')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true')
  const second = (await options.nth(1).textContent()) ?? ''
  await search.press('Enter')
  await expect(search).toHaveAttribute('aria-expanded', 'false')
  await expect(page).toHaveURL(/node=/)
  await expect(page.getByRole('complementary')).toBeVisible()
  expect(second.length).toBeGreaterThan(0)

  await search.fill('grap')
  await expect(search).toHaveAttribute('aria-expanded', 'true')
  await search.press('Escape')
  await expect(search).toHaveAttribute('aria-expanded', 'false')
})

test('Explore points to My meds only while the list is empty, and focus follows', async ({
  page,
}) => {
  await page.goto('./')
  const pointer = page.getByRole('button', { name: 'Check them in My meds' })
  await expect(pointer).toBeVisible()
  await pointer.click()
  await expect(page.getByRole('heading', { name: 'My meds' })).toBeVisible()
  await expect(page.getByLabel('Add a medication')).toBeFocused()

  await page.getByLabel('Add a medication').fill('warfarin')
  await page.getByLabel('Add a medication').press('Enter')
  await page.getByRole('tab', { name: 'Explore' }).click()
  await expect(page.getByRole('button', { name: 'Try grapefruit' })).toBeVisible()
  await expect(pointer).toHaveCount(0)
})

test('the header shows the product name, keeps Color apart from the view tabs, and does not overflow', async ({
  page,
}) => {
  await page.goto('./')
  const title = page.getByRole('heading', { name: 'Food–Drug Interaction Map', level: 1 })
  await expect(title).toBeVisible()
  const box = (await title.boundingBox())!
  const vp = page.viewportSize()!
  expect(box.width).toBeGreaterThan(0)
  expect(box.height).toBeGreaterThan(0)
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  const last = (await page.getByRole('tab', { name: 'My meds' }).boundingBox())!
  const color = page.getByRole('button', { name: 'Color', exact: true })
  const c = (await color.boundingBox())!
  expect(c.x - (last.x + last.width)).toBeGreaterThanOrEqual(16)
  expect(
    await page.locator('.app__bar').evaluate((b) => b.getBoundingClientRect().height),
  ).toBeLessThanOrEqual(130)

  const before = await color.getAttribute('aria-pressed')
  await color.click()
  expect(await color.getAttribute('aria-pressed')).not.toBe(before)
})

test('the view switcher is a tablist with one tab stop and arrow-key activation', async ({
  page,
}) => {
  await page.goto('./')
  const list = page.getByRole('tablist', { name: 'View' })
  await expect(list.getByRole('tab')).toHaveCount(2)
  const explore = list.getByRole('tab', { name: 'Explore' })
  const meds = list.getByRole('tab', { name: 'My meds' })
  await expect(explore).toHaveAttribute('aria-selected', 'true')
  await expect(explore).not.toHaveAttribute('aria-pressed')
  await expect(explore).toHaveAttribute('tabindex', '0')
  await expect(meds).toHaveAttribute('tabindex', '-1')
  await expect(page.getByRole('button', { name: 'Color', exact: true })).toBeVisible()
  await expect(list.getByRole('button')).toHaveCount(0)

  await explore.focus()
  await page.keyboard.press('ArrowRight')
  await expect(meds).toBeFocused()
  await expect(meds).toHaveAttribute('aria-selected', 'true')
  await expect(meds).toHaveAttribute('tabindex', '0')
  await expect(page).toHaveURL(/tab=meds/)
  const panel = page.getByRole('tabpanel', { name: 'My meds' })
  await expect(panel).toBeVisible()
  expect(await meds.getAttribute('aria-controls')).toBe(await panel.getAttribute('id'))
  await page.keyboard.press('Home')
  await expect(explore).toBeFocused()
  await page.keyboard.press('End')
  await expect(meds).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(explore).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel', { name: 'Explore' })).toBeVisible()
})

test('the side panel is a landmark named after the selected item', async ({ page }) => {
  await page.goto('./?node=food%3Agrapefruit')
  await expect(page.getByRole('complementary', { name: 'Grapefruit', exact: true })).toBeVisible()
})

test('panel link-buttons are 24px tall; new-tab sources say so', async ({ page }) => {
  await page.goto('./?node=food:grapefruit')
  const panel = page.getByRole('complementary')
  // Many rows are collapsed; open them all so every link-button is measurable.
  await expect(panel.locator('details').first()).toBeAttached()
  await panel
    .locator('details')
    .evaluateAll((ds) => ds.forEach((d) => ((d as HTMLDetailsElement).open = true)))
  const links = panel.locator('button.link-button')
  await expect(links.first()).toBeVisible()
  for (const b of await links.all()) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(24)
  }
  const src = panel.locator('a[target=_blank]').first()
  await expect(src).toHaveAccessibleName(/\(opens in new tab\)/)
})

test('reference-style buttons: 44px, filled when selected, names not doubled, no slide when reduced', async ({
  page,
}) => {
  await page.goto('./')
  const explore = page.getByRole('tab', { name: 'Explore', exact: true })
  await expect(explore).toBeVisible()
  await expect(page.getByRole('tab', { name: 'My meds', exact: true })).toBeVisible()
  expect((await explore.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const bg = await explore.evaluate((el) => getComputedStyle(el).backgroundColor)
  const ink = await page.evaluate(() => {
    const d = document.createElement('i')
    d.style.color = 'var(--ink)'
    document.body.append(d)
    const c = getComputedStyle(d).color
    d.remove()
    return c
  })
  expect(bg).toBe(ink)
  const mech = page.getByRole('button', { name: 'Mechanisms', exact: true })
  expect((await mech.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const label = mech.locator('.pill-label > span')
  expect(await label.evaluate((el) => getComputedStyle(el).transitionProperty)).toContain(
    'transform',
  )
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await label.evaluate((el) => getComputedStyle(el).transitionProperty)).not.toContain(
    'transform',
  )
})

test('controls over the graph are frosted at rest and solid on focus', async ({ page }) => {
  await page.goto('./')
  await page.mouse.move(0, 0)
  // Computed colour may be rgb(), rgba() or color(srgb … / a): alpha is the last "/ a" or 4th value.
  const alpha = (el: import('@playwright/test').Locator) =>
    el.evaluate((e) => {
      const c = getComputedStyle(e).backgroundColor
      const m = c.match(/\/\s*([\d.]+)\s*\)/) ?? c.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/)
      return m ? Number(m[1]) : 1
    })
  const search = page.getByLabel('Search drugs, foods and mechanisms')
  expect(await alpha(search)).toBeLessThan(1)
  const mech = page.getByRole('button', { name: 'Mechanisms', exact: true })
  await mech.click() // selected pills keep the ink fill; the unselected one is frosted
  await page.mouse.move(0, 0)
  expect(await mech.evaluate((e) => getComputedStyle(e).backdropFilter)).not.toBe('none')
  await search.focus()
  await expect.poll(() => alpha(search)).toBe(1)
})

test.describe('2D map on touch', () => {
  type Pg = import('@playwright/test').Page
  async function to2d(page: Pg, info: { project: { name: string } }, motion = false) {
    // No transitions by default: on a busy machine the first fit can outlast the wait below.
    await page.emulateMedia({ reducedMotion: motion ? 'no-preference' : 'reduce' })
    await page.goto('./')
    if (info.project.name !== 'mobile') await page.getByRole('button', { name: '2D' }).click()
    await expect(page.locator('svg.graph2d')).toBeVisible()
    await page.waitForTimeout(700)
  }
  const scale = (page: Pg) =>
    page.evaluate(
      () => (document.querySelector('svg.graph2d > g') as SVGGElement).getScreenCTM()!.a,
    )

  test('zoom in, zoom out and reset are 44px buttons that move the map', async ({ page }, info) => {
    await to2d(page, info)
    const before = await scale(page)
    for (const name of ['Zoom in', 'Zoom out', 'Reset map view']) {
      const box = await page.getByRole('button', { name }).boundingBox()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)
    }
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await expect.poll(() => scale(page)).toBeGreaterThan(before * 1.5)
    await page.getByRole('button', { name: 'Zoom out' }).click()
    await page.getByRole('button', { name: 'Zoom out' }).click()
    await expect.poll(() => scale(page)).toBeLessThan(before * 0.9)
    await page.getByRole('button', { name: 'Reset map view' }).click()
    await expect.poll(async () => Math.abs((await scale(page)) - before) < 0.01).toBe(true)
  })

  const clamp = (k: number) => Math.min(4, Math.max(0.2, k))
  // Screen point = world point * a + (e, f).
  const view = (page: Pg) =>
    page.evaluate(() => {
      const { a, e, f } = document.querySelector<SVGGElement>('svg.graph2d > g')!.getScreenCTM()!
      return { a, e, f }
    })
  type View = Awaited<ReturnType<typeof view>>
  /** Where the map spot under screen point `at` has gone, going from one view to another. */
  const carried = (at: { x: number; y: number }, from: View, to: View) => ({
    x: ((at.x - from.e) / from.a) * to.a + to.e,
    y: ((at.y - from.f) / from.a) * to.a + to.f,
  })
  /** Where the view centre (viewBox 0,0) is on screen, and a point clear of every control. */
  const points = async (page: Pg) => {
    const centre = await page.evaluate(() => {
      const { e, f } = document.querySelector<SVGSVGElement>('svg.graph2d')!.getScreenCTM()!
      return { x: e, y: f }
    })
    // Whole pixels: a MouseEvent drops the fraction of clientX and clientY.
    return { centre, at: { x: Math.round(centre.x) + 60, y: Math.round(centre.y) - 40 } }
  }
  const touch = (page: Pg, type: string, ...at: { x: number; y: number }[]) =>
    page.evaluate(
      ([type, at]) => {
        const target = document.querySelector('svg.graph2d')!
        const touches = at.map(
          (p, identifier) => new Touch({ identifier, target, clientX: p.x, clientY: p.y }),
        )
        const down = type === 'touchend' ? [] : touches
        const init = { touches: down, changedTouches: touches, bubbles: true, cancelable: true }
        target.dispatchEvent(new TouchEvent(type, init))
      },
      [type, at] as const,
    )

  const doubleTap = async (page: Pg, at: { x: number; y: number }) => {
    for (let i = 0; i < 2; i++) {
      await touch(page, 'touchstart', at)
      await touch(page, 'touchend', at)
    }
  }
  // The page clock holds animation frames until runFor, so presses land exactly where we say:
  // d3 has drawn nothing between two of them unless the test runs the clock.
  async function frozen(page: Pg, info: { project: { name: string } }, motion: boolean) {
    await page.clock.install()
    await to2d(page, info, motion)
    await page.clock.pauseAt(Date.now() + 60_000)
    await page.clock.runFor(1000) // past the first fit
  }

  test.describe('with reduced motion', () => {
    for (const how of ['double-click', 'shift double-click', 'double-tap'] as const) {
      test(`a ${how} zooms about the spot with no animation`, async ({ page }, info) => {
        test.skip(how === 'double-tap' && info.project.name !== 'mobile', 'touch devices only')
        await frozen(page, info, false)
        const { at } = await points(page)
        const from = await view(page)
        const shiftKey = how === 'shift double-click'
        if (how === 'double-tap') await doubleTap(page, at)
        else
          await page
            .locator('svg.graph2d')
            .dispatchEvent('dblclick', { clientX: at.x, clientY: at.y, shiftKey })
        const to = await view(page) // no frame has been drawn since the gesture
        expect(to.a).toBeCloseTo(clamp(from.a * (shiftKey ? 0.5 : 2)), 3)
        const spot = carried(at, from, to)
        expect(spot.x).toBeCloseTo(at.x, 0)
        expect(spot.y).toBeCloseTo(at.y, 0)
      })
    }
  })

  test.describe('with motion on', () => {
    const animated = (page: Pg, info: { project: { name: string } }) => frozen(page, info, true)
    // Clicks dispatched in one task: no frame can be drawn between them.
    const press = (page: Pg, ...names: string[]) =>
      page.evaluate((labels) => {
        for (const l of labels)
          document.querySelector<HTMLButtonElement>(`button[aria-label="${l}"]`)!.click()
      }, names)
    const settled = async (page: Pg) => {
      await page.clock.runFor(1000)
      return scale(page)
    }
    const wheel = (page: Pg, deltaY: number) =>
      page.locator('svg.graph2d').dispatchEvent('wheel', { deltaY })

    // `room` is pressed first, so the sequence starts away from the 0.2 to 4 limits.
    for (const [room, names] of [
      ['Zoom in', ['Zoom out', 'Zoom out']],
      ['Zoom out', ['Zoom in', 'Zoom in']],
      ['Zoom out', ['Zoom in', 'Zoom in', 'Zoom out']],
    ] as const) {
      for (const gap of [0, 100]) {
        test(`${names.join(', ')} ${gap} ms apart each apply in full`, async ({ page }, info) => {
          await animated(page, info)
          await press(page, room)
          const before = await settled(page)
          for (const name of names) {
            await press(page, name)
            if (gap) await page.clock.runFor(gap)
          }
          const expected = names.reduce((k, n) => clamp(k * (n === 'Zoom in' ? 2 : 0.5)), before)
          expect(await settled(page)).toBeCloseTo(expected, 3)
        })
      }
    }

    test('a wheel zoom between two presses is not undone', async ({ page }, info) => {
      await animated(page, info)
      const before = await scale(page)
      await press(page, 'Zoom in')
      await page.clock.runFor(100)
      const partWay = await scale(page)
      expect(partWay).toBeGreaterThan(before)
      await wheel(page, 100)
      const wheeled = await scale(page)
      expect(wheeled).toBeLessThan(partWay)
      await press(page, 'Zoom out')
      expect(await settled(page)).toBeCloseTo(clamp(wheeled / 2), 3)
    })

    // d3 interrupts a transition only when a wheel gesture starts, not on its later steps.
    test('a later step of a wheel gesture is not undone by a press', async ({ page }, info) => {
      await animated(page, info)
      await wheel(page, 100)
      await press(page, 'Zoom in')
      await page.clock.runFor(50) // inside the wheel gesture's 150 ms idle window
      await wheel(page, 100)
      const wheeled = await scale(page)
      expect(await settled(page)).toBeCloseTo(wheeled, 3)
    })

    test('a wheel step past the zoom limit leaves a press running', async ({ page }, info) => {
      await animated(page, info)
      for (let i = 0; i < 5; i++) await press(page, 'Zoom in')
      expect(await settled(page)).toBeCloseTo(4, 3)
      await press(page, 'Zoom out')
      await wheel(page, -100)
      expect(await settled(page)).toBeCloseTo(2, 3)
    })

    test('a pinch in progress is not undone by a press', async ({ page }, info) => {
      test.skip(info.project.name !== 'mobile', 'd3 listens for touch only on touch devices')
      await animated(page, info)
      const pinch = (type: string, spread: number) =>
        page.evaluate(
          ([type, spread]) => {
            const target = document.querySelector('svg.graph2d')!
            const touches = [-spread, spread].map(
              (x, identifier) => new Touch({ identifier, target, clientX: 200 + x, clientY: 300 }),
            )
            const init = { touches, changedTouches: touches, bubbles: true, cancelable: true }
            target.dispatchEvent(new TouchEvent(type, init))
          },
          [type, spread] as const,
        )
      await pinch('touchstart', 100)
      await press(page, 'Zoom in')
      await page.clock.runFor(50)
      await pinch('touchmove', 60)
      const pinched = await scale(page)
      expect(await settled(page)).toBeCloseTo(pinched, 3)
    })

    for (const how of ['double-click', 'double-tap'] as const) {
      for (const gap of [0, 100]) {
        test(`a press ${gap} ms into a ${how} zoom builds on its end`, async ({ page }, info) => {
          test.skip(how === 'double-tap' && info.project.name !== 'mobile', 'touch devices only')
          await animated(page, info)
          await press(page, 'Zoom out') // room below the upper limit
          await settled(page)
          const { centre, at } = await points(page)
          const from = await view(page)
          if (how === 'double-click')
            await page
              .locator('svg.graph2d')
              .dispatchEvent('dblclick', { clientX: at.x, clientY: at.y })
          else await doubleTap(page, at)
          if (gap) await page.clock.runFor(gap)
          await press(page, 'Zoom in')
          await page.clock.runFor(1000)
          const to = await view(page)
          expect(to.a).toBeCloseTo(clamp(from.a * 4), 3)
          // The tapped spot stays put through the double zoom, then the press doubles its
          // distance from the centre.
          const spot = carried(at, from, to)
          expect(spot.x).toBeCloseTo(2 * at.x - centre.x, 0)
          expect(spot.y).toBeCloseTo(2 * at.y - centre.y, 0)
        })
      }
    }

    test('shift double-click zooms out about the pointer', async ({ page }, info) => {
      await animated(page, info)
      const { at } = await points(page)
      const from = await view(page)
      await page
        .locator('svg.graph2d')
        .dispatchEvent('dblclick', { clientX: at.x, clientY: at.y, shiftKey: true })
      await page.clock.runFor(1000)
      const to = await view(page)
      expect(to.a).toBeCloseTo(clamp(from.a / 2), 3)
      const spot = carried(at, from, to)
      expect(spot.x).toBeCloseTo(at.x, 0)
      expect(spot.y).toBeCloseTo(at.y, 0)
    })

    // Pressed either before the drag, or from the keyboard while the mouse button is held.
    for (const when of ['before', 'during'] as const) {
      test(`a drag is not undone by a button zoom pressed ${when} it`, async ({ page }, info) => {
        await animated(page, info)
        const { at } = await points(page)
        await page.mouse.move(at.x, at.y)
        if (when === 'before') await press(page, 'Zoom in')
        await page.clock.runFor(50)
        await page.mouse.down()
        if (when === 'during') await press(page, 'Zoom in')
        await page.clock.runFor(50)
        await page.mouse.move(at.x - 90, at.y + 50)
        const dragged = await view(page)
        await page.clock.runFor(1000)
        expect(await view(page)).toEqual(dragged)
        await page.mouse.up()
        await page.clock.runFor(10) // d3 swallows clicks until a timeout after a drag
        await press(page, 'Zoom out')
        expect(await settled(page)).toBeCloseTo(clamp(dragged.a / 2), 3)
      })
    }

    test('a press during Reset map view scales from the reset view', async ({ page }, info) => {
      await animated(page, info)
      const fitted = await scale(page)
      await press(page, 'Zoom in')
      await settled(page)
      await press(page, 'Reset map view', 'Zoom in')
      expect(await settled(page)).toBeCloseTo(clamp(fitted * 2), 3)
    })
  })

  test('labels are at least 11px on screen', async ({ page }, info) => {
    await to2d(page, info)
    const px = await page.evaluate(() => {
      const t = document.querySelector('svg.graph2d text.label--group') as SVGTextElement
      return parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM()!.a
    })
    expect(px).toBeGreaterThanOrEqual(10.9)
  })

  test('no two visible labels overlap at 360px, before or after zooming in', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto('./')
    await expect(page.locator('svg.graph2d')).toBeVisible()
    await page.waitForTimeout(700)
    const overlaps = () =>
      page.evaluate(() => {
        const rs = [...document.querySelectorAll('svg.graph2d text.label.is-labelled')]
          .filter((e) => getComputedStyle(e).visibility !== 'hidden')
          .map((e) => e.getBoundingClientRect())
        let n = 0
        for (let i = 0; i < rs.length; i++)
          for (let j = i + 1; j < rs.length; j++)
            if (
              rs[i].left < rs[j].right &&
              rs[j].left < rs[i].right &&
              rs[i].top < rs[j].bottom &&
              rs[j].top < rs[i].bottom
            )
              n++
        return { n, shown: rs.length }
      })
    const before = await overlaps()
    expect(before.shown).toBeGreaterThan(0)
    expect(before.n).toBe(0)
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await page.waitForTimeout(400)
    const after = await overlaps()
    expect(after.n).toBe(0)
    expect(after.shown).toBeGreaterThanOrEqual(1)
  })

  test('no visible labels overlap at 360px while a no-match search dims the map', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto('./')
    await expect(page.locator('svg.graph2d')).toBeVisible()
    await page.getByLabel('Search drugs, foods and mechanisms').fill('ibuprofen')
    await expect(page.locator('svg.graph2d g.node.is-dim').first()).toBeAttached()
    await page.waitForTimeout(700)
    const { n, shown } = await page.evaluate(() => {
      const rs = [...document.querySelectorAll('svg.graph2d text.label.is-labelled')]
        .filter((e) => getComputedStyle(e).visibility !== 'hidden')
        .map((e) => e.getBoundingClientRect())
      const slack = 2
      let n = 0
      for (let i = 0; i < rs.length; i++)
        for (let j = i + 1; j < rs.length; j++)
          if (
            rs[i].left + slack < rs[j].right &&
            rs[j].left + slack < rs[i].right &&
            rs[i].top + slack < rs[j].bottom &&
            rs[j].top + slack < rs[i].bottom
          )
            n++
      return { n, shown: rs.length }
    })
    expect(shown).toBeGreaterThan(0)
    expect(n).toBe(0)
  })

  test('a tap near a node, off its drawn shape, selects it', async ({ page }, info) => {
    await to2d(page, info)
    const c = await page.evaluate(() => {
      const r = document.querySelector('svg.graph2d g.node--food .shape')!.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    })
    await page.mouse.click(c.x + 8, c.y + 8)
    await expect(page.getByRole('complementary')).toBeVisible()
  })
})

test('long panels jump to a Severity group', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('./?node=food:grapefruit')
  const panel = page.getByRole('complementary')
  const nav = panel.getByRole('navigation', { name: 'Jump to severity' })
  await expect(nav).toBeVisible()
  const links = nav.getByRole('link')
  expect(await links.count()).toBeGreaterThanOrEqual(2)
  const box = await links.first().boundingBox()
  expect(box!.height).toBeGreaterThanOrEqual(44)

  const last = links.last()
  await last.focus()
  await page.keyboard.press('Enter')
  const target = panel.locator('h3').filter({ hasText: (await last.innerText()).split(/\s/)[0] })
  await expect(target.first()).toBeFocused()
  // Smooth scrolling is still moving; retry until the heading settles inside the panel.
  await expect(async () => {
    const [p, h] = await Promise.all([panel.boundingBox(), target.first().boundingBox()])
    expect(h!.y).toBeGreaterThanOrEqual(p!.y - 1)
    expect(h!.y + h!.height).toBeLessThanOrEqual(p!.y + p!.height + 1)
  }).toPass()
})

test('a typo offers "Did you mean" and picking it opens the panel', async ({ page }) => {
  await page.goto('./')
  const search = page.getByLabel('Search drugs, foods and mechanisms')
  await search.fill('grapefuit')
  await expect(page.getByText('Did you mean', { exact: true })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: /suggestion/ })).toBeVisible()
  await page.getByRole('option', { name: /Grapefruit/ }).click()
  await expect(
    page.getByRole('complementary').getByRole('heading', { name: 'Grapefruit', exact: true }),
  ).toBeVisible()
})
