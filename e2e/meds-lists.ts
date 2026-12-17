import type { Page } from '@playwright/test'

// Medication lists shared by the medication-list specs (collapse, heading counts, pairings).
// The Food warning collapse threshold is 5 rows. OVER_COLLAPSE_THRESHOLD gives more than 5 rows
// (collapsed; each Medication yields several Food warning rows). AT_OR_UNDER_COLLAPSE_THRESHOLD stays at or under 5.
// ONE_MEDICATION_WITH_PAIRINGS and TWO_MEDICATIONS_ONE_WITH_PAIRINGS feed the Helpful pairings specs.
export const OVER_COLLAPSE_THRESHOLD = ['warfarin', 'levothyroxine', 'ciprofloxacin', 'metformin']
export const AT_OR_UNDER_COLLAPSE_THRESHOLD = ['metformin']
export const ONE_MEDICATION_WITH_PAIRINGS = ['metformin']
export const TWO_MEDICATIONS_ONE_WITH_PAIRINGS = ['linezolid', 'metformin']

/** Opens My meds and adds each medication through the "Add a medication" field. */
export async function addMeds(page: Page, meds: string[]) {
  await page.goto('./?tab=meds')
  const input = page.getByLabel('Add a medication')
  for (const m of meds) {
    await input.fill(m)
    await input.press('Enter')
  }
}
