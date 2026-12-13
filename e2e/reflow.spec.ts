import { expect, test, type Locator, type Page } from '@playwright/test'
import { helpsHeading, helpsSection, openHelps, openPanelHelps } from './helps.ts'

// WCAG 1.4.10 Reflow (320 CSS px; 320×256 is 1280×1024 at 400%) and 1.4.12 Text Spacing (#252).
test.use({ viewport: { width: 320, height: 256 } })

const TEXT_SPACING = `
  * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
  p { margin-bottom: 2em !important; }
`

const openAll = (root: Locator) =>
  root.evaluate((el) => el.querySelectorAll('details').forEach((d) => (d.open = true)))

const chromeControls = (page: Page) => [
  page.getByRole('tab', { name: 'Explore' }),
  page.getByRole('tab', { name: 'My meds' }),
  page.getByRole('button', { name: /^Color/ }),
  page.getByRole('contentinfo').locator('summary'),
  page.getByRole('button', { name: 'About the data' }),
]

async function openDrugPanel(page: Page) {
  await page.goto('./?node=drug:warfarin')
  const panel = page.locator('aside.panel')
  await expect(panel.locator('.panel__title')).not.toHaveText('…')
  await expect(page.locator('svg.graph2d')).toBeVisible()
  await openAll(panel)
  return panel
}

/** Helpful pairing section shown, its rows opened. */
async function openHelpsRows(page: Page, withMeal: boolean) {
  await openHelps(page, withMeal)
  const root = page.locator('.meds')
  await openAll(root)
  await expect(helpsSection(page, withMeal).getByRole('link').first()).toBeVisible()
  return root
}

const helpsControls = (withMeal: boolean) => (page: Page) => [
  helpsHeading(page, withMeal),
  helpsSection(page, withMeal).locator('.pairing-meaning'),
  helpsSection(page, withMeal).getByRole('link').first(),
  ...chromeControls(page),
]

const pages: {
  name: string
  content: string[]
  open: (page: Page) => Promise<Locator>
  controls: (page: Page) => Locator[]
}[] = [
  {
    name: 'My meds',
    content: ['.meds'],
    async open(page) {
      await page.goto('./?tab=meds')
      const input = page.getByLabel('Add a medication')
      for (const m of ['simvastatin', 'amlodipine', 'warfarin', 'Eliquis', 'levothyroxine']) {
        await input.fill(m)
        await input.press('Enter')
      }
      await expect(page.getByRole('heading', { name: 'Foods to watch' })).toBeVisible()
      await input.blur()
      const root = page.locator('.meds')
      await openAll(root)
      // Rows load their Interactions when opened; measure only once they are all there.
      await expect
        .poll(() =>
          root.evaluate((el) => {
            const rows = [...el.querySelectorAll('.warning')]
            return rows.length > 0 && rows.every((w) => w.querySelector('.irow'))
          }),
        )
        .toBe(true)
      await openAll(root)
      return root
    },
    controls: (page) => [
      page.getByLabel('Add a medication'),
      page.getByRole('button', { name: 'Clear all' }),
      ...chromeControls(page),
    ],
  },
  {
    name: 'My meds, Helps to take with',
    content: ['.meds'],
    async open(page) {
      return openHelpsRows(page, false)
    },
    controls: helpsControls(false),
  },
  {
    name: 'Can I have a meal?, Helps to take with',
    content: ['.meds'],
    async open(page) {
      return openHelpsRows(page, true)
    },
    controls: helpsControls(true),
  },
  {
    name: 'Explore Drug panel',
    content: ['aside.panel', '.explore__bar', '.legend'],
    open: openDrugPanel,
    controls: (page) => [
      ...['Previous drug', 'Next drug', 'Close panel', 'Add to My meds: Warfarin'].map((name) =>
        page.getByRole('button', { name }),
      ),
      // The map's own controls stay clear of the panel and its zoom row.
      page.getByRole('combobox'),
      ...['Mechanisms', /^Avoid/, /^Caution/, /^Monitor/, /^Minimal/, 'Zoom in', 'Zoom out'].map(
        (name) => page.getByRole('button', { name }),
      ),
      ...chromeControls(page),
    ],
  },
  {
    name: 'Explore Drug panel, Drug added to My meds',
    content: ['aside.panel', '.explore__bar', '.legend'],
    async open(page) {
      const panel = await openDrugPanel(page)
      await panel.getByRole('button', { name: 'Add to My meds: Warfarin' }).click()
      await expect(panel.getByText('On your list')).toBeVisible()
      return panel
    },
    controls: (page) => [
      ...['Open My meds', 'Close panel'].map((name) => page.getByRole('button', { name })),
      ...chromeControls(page),
    ],
  },
  {
    name: 'About the data',
    content: ['.about'],
    async open(page) {
      await page.goto('./')
      await page.getByRole('button', { name: 'About the data' }).click()
      const dialog = page.getByRole('dialog', { name: 'About the data' })
      await expect(dialog).toBeVisible()
      return dialog
    },
    // No header or footer controls: they are inert behind the modal dialog.
    controls: (page) => [
      page.getByRole('button', { name: 'Download the interactions (CSV)' }),
      page.getByRole('dialog').getByRole('button', { name: 'Close' }),
    ],
  },
]

/** Neither the page nor the box the content scrolls in scrolls sideways. */
async function expectNoSidewaysScroll(page: Page, root: Locator) {
  const doc = await page.evaluate(() => {
    const d = document.documentElement
    return d.scrollWidth - d.clientWidth
  })
  expect(doc, 'document').toBeLessThanOrEqual(0)
  const box = await root.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(box, 'content box').toBeLessThanOrEqual(0)
}

/** Scrolled to, the control is wholly on screen and nothing lies over its centre. */
async function expectReachable(control: Locator) {
  await control.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(control).toBeInViewport({ ratio: 0.99 })
  // A person cannot scroll a box that hides its overflow; scrollIntoView can.
  const forced = await control.evaluate((el) => {
    for (let a = el.parentElement; a; a = a.parentElement)
      if (a.scrollTop && /hidden|clip/.test(getComputedStyle(a).overflowY)) return a.className
    return null
  })
  expect(forced, `only reachable by script: ${control.toString()}`).toBeNull()
  const covered = await control.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return el.contains(hit) ? null : (hit?.outerHTML.slice(0, 120) ?? 'nothing')
  })
  expect(covered, `covering ${control.toString()}`).toBeNull()
}

/**
 * Text cut off or pushed out of its box: off the screen, outside an ancestor that clips or scrolls
 * sideways, or outside its own button, chip, badge, summary or heading.
 */
const spilledText = (page: Page, selectors: string[]) =>
  page.evaluate((selectors) => {
    const out = new Set<string>()
    for (const root of selectors.flatMap((s) => [...document.querySelectorAll(s)])) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent!.trim()
        const el = node.parentElement!
        if (!text || !el.checkVisibility({ visibilityProperty: true })) continue
        const ancestors: Element[] = []
        for (let a: Element | null = el; a && a !== document.body; a = a.parentElement)
          ancestors.push(a)
        // Screen-reader-only text is clipped on purpose.
        const srOnly = ancestors.some((a) => {
          const s = getComputedStyle(a)
          return s.clipPath === 'inset(50%)' || s.clip === 'rect(0px, 0px, 0px, 0px)'
        })
        if (srOnly) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const t of range.getClientRects()) {
          if (!t.width) continue
          const fail = (why: string, box: Element) =>
            out.add(`"${text.slice(0, 40)}" ${why} ${box.getAttribute('class') || box.tagName}`)
          const outside = (b: DOMRect) => t.left < b.left - 1 || t.right > b.right + 1
          if (t.left < -1 || t.right > innerWidth + 1) fail('off screen in', el)
          const own = el.closest('button, .chip, .badge, summary, h1, h2, h3, h4')
          const box = own?.getBoundingClientRect()
          if (box && (outside(box) || t.top < box.top - 3 || t.bottom > box.bottom + 3))
            fail('spills out of', own!)
          for (const a of ancestors) {
            const s = getComputedStyle(a)
            const b = a.getBoundingClientRect()
            if (s.overflowX !== 'visible' && outside(b)) fail('cut sideways by', a)
            // Half-leading may poke past a tight box; more than 3px is a cut glyph.
            if (/hidden|clip/.test(s.overflowY) && (t.top < b.top - 3 || t.bottom > b.bottom + 3))
              fail('cut top or bottom by', a)
          }
        }
      }
    }
    return [...out]
  }, selectors)

/** Pairs of blocks (controls, chips, badges, headings, paragraphs) that cover each other. */
const overlaps = (page: Page, selectors: string[]) =>
  page.evaluate((selectors) => {
    const out: string[] = []
    const name = (el: Element) => `${el.tagName}.${el.className} "${el.textContent!.slice(0, 30)}"`
    for (const root of selectors.flatMap((s) => [...document.querySelectorAll(s)])) {
      const boxes = [
        ...root.querySelectorAll('button, a, input, summary, .chip, .badge, h2, h3, p'),
      ]
        .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !el.closest('.sr-only'))
        // An inline link wraps over lines; its bounding box covers the neighbouring text.
        .filter((el) => getComputedStyle(el).display !== 'inline')
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 1 && r.height > 1)
      boxes.forEach((a, i) =>
        boxes.slice(i + 1).forEach((b) => {
          if (a.el.contains(b.el) || b.el.contains(a.el)) return
          const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
          const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
          if (x > 1 && y > 1) out.push(`${name(a.el)} × ${name(b.el)} by ${x | 0}×${y | 0}`)
        }),
      )
    }
    return out
  }, selectors)

for (const { name, content, open, controls } of pages) {
  for (const spaced of [false, true]) {
    const title = `320×256 ${name}${spaced ? ' with text spacing' : ''}`
    test(`${title}: reflows and keeps every control`, async ({ page }) => {
      const root = await open(page)
      if (spaced) await page.addStyleTag({ content: TEXT_SPACING })
      await expectNoSidewaysScroll(page, root)
      // The disclaimer stays on screen without scrolling to it (DESIGN.md).
      await expect(page.getByRole('contentinfo')).toBeInViewport({ ratio: 0.99 })
      const roots = ['.app__bar', '.app__footer', ...content]
      // A renamed class would otherwise measure nothing and pass.
      for (const selector of roots) await expect(page.locator(selector)).toHaveCount(1)
      expect.soft(await spilledText(page, roots), 'clipped or spilled text').toEqual([])
      expect.soft(await overlaps(page, roots), 'overlapping boxes').toEqual([])
      for (const control of controls(page)) await expectReachable(control)
      await expect(page.getByRole('contentinfo')).toBeInViewport({ ratio: 0.99 })
    })
  }
}

// A wheel or swipe on the map pans it, so Explore needs an edge beside the map that scrolls.
test('320×256 Explore scrolls from the edge beside the map', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('svg.graph2d')).toBeVisible()
  const view = page.locator('.app__panel')
  const box = (await view.boundingBox())!
  const scrollTop = () => view.evaluate((el) => el.scrollTop)
  // Half-way down, where the middle of the view is all map.
  await view.evaluate((el) => (el.scrollTop = (el.scrollHeight - el.clientHeight) / 2))
  const middle = await scrollTop()
  expect(middle).toBeGreaterThan(0)
  // Without this the wheel could land on a taller bar and pass with no edge at all.
  const onMap = (x: number) =>
    page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y)?.closest('.graph-host'),
      [x, box.y + box.height / 2],
    )
  expect(await onMap(box.x + box.width / 2)).toBe(true)
  expect(await onMap(box.x + 20)).toBe(false)
  await page.mouse.move(box.x + 20, box.y + box.height / 2)
  await page.mouse.wheel(0, -2000)
  await expect.poll(scrollTop).toBe(0)
  await page.mouse.wheel(0, 2000)
  await expect.poll(scrollTop).toBeGreaterThan(middle)
})

// A long Drug name in "Helps to take with" wraps instead of pushing the row sideways.
for (const [where, withMeal] of [
  ['My meds', false],
  ['Can I have a meal?', true],
] as const) {
  test(`320×256 ${where}: a long Drug name in Helps to take with wraps`, async ({ page }) => {
    const root = await openHelpsRows(page, withMeal)
    const section = helpsSection(page, withMeal)
    const name = section.locator('li.irow--pairing .irow__name').first()
    const LONG = 'Hydroxyprogesterone-caproate-extended-release-suspension'
    // Real names are short, so swap the text in the DOM; nothing re-renders it.
    await name.evaluate((el, t) => {
      // Explore-style rows make the name a button; here it may be plain text.
      const target = el.querySelector('button') ?? el
      target.textContent = t
    }, LONG)
    await expect(name).toContainText(LONG)
    expect(
      await name.evaluate(
        (el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
      ),
      'name wraps onto more than one line',
    ).toBeGreaterThan(1.5)
    await expectNoSidewaysScroll(page, root)
    // A renamed class would otherwise scan nothing and pass.
    await expect(page.locator('.meds')).toHaveCount(1)
    expect(await spilledText(page, ['.meds'])).toEqual([])
    const rowSpill = await section
      .locator('li.irow--pairing')
      .first()
      .evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(rowSpill, 'row').toBeLessThanOrEqual(0)
  })
}

// A long Drug name in the Explore side panel's Helpful pairings wraps instead of pushing the row sideways.
test('320×256 Explore side panel: a long Drug name in Helpful pairings wraps', async ({ page }) => {
  // A Food panel lists Drug names, the case a long name matters for.
  const { panel, section } = await openPanelHelps(page, 'food:a-meal')
  await openAll(panel)
  const name = section.locator('li.irow--pairing .irow__name').first()
  const LONG = 'Hydroxyprogesterone-caproate-extended-release-suspension'
  // Real names are short, so swap the text in the DOM; nothing re-renders it.
  await name.evaluate((el, t) => {
    const target = el.querySelector('button') ?? el
    target.textContent = t
  }, LONG)
  await expect(name).toContainText(LONG)
  expect(
    await name.evaluate(
      (el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
    ),
    'name wraps onto more than one line',
  ).toBeGreaterThan(1.5)
  await expectNoSidewaysScroll(page, panel)
  // A renamed class would otherwise scan nothing and pass.
  await expect(page.locator('aside.panel section.panel__pairs')).toHaveCount(1)
  expect(await spilledText(page, ['aside.panel section.panel__pairs'])).toEqual([])
  const rowSpill = await section
    .locator('li.irow--pairing')
    .first()
    .evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(rowSpill, 'row').toBeLessThanOrEqual(0)
})
