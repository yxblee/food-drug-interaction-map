import type { FoodWarning } from '../meds/checkMeds.ts'

/**
 * The Interaction rows of a Food panel that affect a listed Medication, by Interaction id, read off
 * checkFood's answer so the panel agrees with "Can I have…?". The value names the listed members
 * when the row is recorded on a Drug class; a Direct row is empty, since it already names the Drug.
 */
export function yourMedsByRow(warnings: FoodWarning[]): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const { affected } of warnings)
    for (const { drug, interaction, inheritedFrom } of affected) {
      const names = out.get(interaction.id) ?? []
      if (inheritedFrom) names.push(drug.name)
      out.set(interaction.id, names)
    }
  return out
}
