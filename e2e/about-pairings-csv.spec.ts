import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test('About the data: downloads the Helpful pairings as their own dated .csv, by keyboard', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'About the data' }).click()
  const btn = page.getByRole('button', { name: 'Download the Helpful pairings (CSV)' })
  await expect(btn).toBeVisible()
  expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await btn.focus()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Enter'),
  ])
  expect(download.suggestedFilename()).toMatch(
    /^food-drug-helpful-pairings-\d{4}-\d{2}-\d{2}\.csv$/,
  )
  const lines = readFileSync(await download.path(), 'utf8').split('\r\n')
  expect(lines[0]).toContain('not medical advice')
  expect(lines[1]).toBe('Drug,Food,Mechanisms,Summary,Advice,Reviewed,Citation URLs')
  expect(lines.filter(Boolean).length).toBeGreaterThan(2) // at least one pairing row
  // Pairings stay out of the Interactions file (ADR 0005): it keeps its own header.
  expect(lines.join('\n')).not.toContain('Severity')
})

test('About the data: the two downloads are named apart and the text points at the pairings file', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'About the data' }).click()
  const dlg = page.getByRole('dialog', { name: 'About the data' })
  await expect(dlg.getByRole('button', { name: 'Download the interactions (CSV)' })).toBeVisible()
  await expect(
    dlg.getByText('Helpful pairings are not included; they have their own file.'),
  ).toBeVisible()
})
