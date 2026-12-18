import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { addMeds } from './meds-lists.ts'

const panel = (page: Page) => page.getByRole('complementary')
const chips = (page: Page) => page.getByRole('list', { name: 'Your medications' })
const openWarfarin = (page: Page) =>
  chips(page).getByRole('button', { name: 'Open Warfarin in Explore' })

// Warfarin by Brand name, Lovastatin, and a name outside the Dataset.
const CHIP_MEDS = ['coumadin', 'lovastatin', 'zzzz tonic']
async function addChipMeds(page: Page) {
  await addMeds(page, CHIP_MEDS)
  await expect(chips(page).getByRole('listitem')).toHaveCount(3)
}

for (const how of ['click', 'Enter'] as const) {
  test(`${how} on a chip opens the Drug in Explore, and Back returns to My meds`, async ({
    page,
  }) => {
    await addChipMeds(page)
    const before = await chips(page).getByRole('listitem').allTextContents()

    if (how === 'click') await openWarfarin(page).click()
    else await openWarfarin(page).press('Enter')

    await expect(page).toHaveURL(/[?&]node=drug(%3A|:)warfarin/)
    await expect(page.getByRole('tab', { name: 'Explore' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(panel(page).getByRole('heading', { level: 2, name: 'Warfarin' })).toBeVisible()
    await expect
      .poll(() => panel(page).evaluate((el) => el.contains(document.activeElement)))
      .toBe(true)

    await page.goBack()
    await expect(page.getByRole('tab', { name: 'My meds' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(chips(page).getByRole('listitem')).toHaveText(before)
  })
}

test('the control is a 44px target apart from Remove; not-checked chips have none', async ({
  page,
}) => {
  await addChipMeds(page)
  await expect(chips(page).getByRole('button', { name: /in Explore$/ })).toHaveCount(2)
  const unchecked = chips(page).getByRole('listitem').filter({ hasText: 'zzzz tonic' })
  await expect(unchecked.getByRole('button')).toHaveCount(1)

  const open = (await openWarfarin(page).boundingBox())!
  const remove = (await chips(page).getByRole('button', { name: 'Remove Warfarin' }).boundingBox())!
  expect(open.height).toBeGreaterThanOrEqual(44)
  expect(open.width).toBeGreaterThanOrEqual(44)
  expect(remove.x).toBeGreaterThanOrEqual(open.x + open.width)

  const { violations } = await new AxeBuilder({ page }).include('.meds__picker').analyze()
  expect(violations).toEqual([])

  // The name still prints: the list is the content, not a screen control.
  await page.emulateMedia({ media: 'print' })
  await expect(chips(page).getByRole('listitem').first()).toContainText('Warfarin', {
    useInnerText: true,
  })
})
