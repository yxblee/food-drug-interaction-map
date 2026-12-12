import { SEVERITIES } from '@fdi/schema'
import { SEVERITY_LABEL } from '../explore/SeverityBadge.tsx'
import type { FoodWarning } from './checkMeds.ts'

export const NOT_EXHAUSTIVE = "Our dataset is not exhaustive. Ask your pharmacist if you're unsure."

/** Copy and the printed header say this in the same words. */
export const notCheckedLine = (names: string[]) =>
  `Not checked (not in our dataset): ${names.join(', ')}.`

/** The screen and Copy say this in the same words. */
export const noFoodsLine = (names: string[]) =>
  `No Foods to watch in our dataset for ${names.join(', ')}. ${NOT_EXHAUSTIVE}`

export type FoodWarningsTextOptions = {
  covered?: string
  notChecked?: string[]
  noFoodMeds?: string[]
}

/** Plain-text Foods to watch for the clipboard: the same Severity groups Print shows, no links. */
export function foodWarningsToText(
  warnings: FoodWarning[],
  date: string,
  { covered, notChecked = [], noFoodMeds = [] }: FoodWarningsTextOptions = {},
): string {
  const head =
    `Foods to watch, ${date}. Informational only, not medical advice.` +
    (covered ? `\nMedications covered: ${covered}.` : '') +
    (notChecked.length
      ? `\n${notCheckedLine(notChecked)}\nBeing missing here doesn't mean it's safe; ask your pharmacist.`
      : '')
  if (!warnings.length) {
    if (covered) return `${head}\n\n${noFoodsLine(['the medications covered'])}`
    return notChecked.length ? head : `${head}\n\nAdd medications to see which foods to watch.`
  }
  const groups = SEVERITIES.flatMap((sev) => {
    const rows = warnings
      .filter((w) => w.severity === sev)
      .flatMap((w) =>
        w.affected.map(
          (h) => `- ${w.food.name} (${h.drug.name}). What to do: ${h.interaction.advice}`,
        ),
      )
    return rows.length ? [[SEVERITY_LABEL[sev], ...rows].join('\n')] : []
  })
  return [head, ...groups, ...(noFoodMeds.length ? [noFoodsLine(noFoodMeds)] : [])].join('\n\n')
}
