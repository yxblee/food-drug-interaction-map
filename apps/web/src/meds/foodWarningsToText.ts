import { SEVERITIES } from '@fdi/schema'
import { SEVERITY_LABEL } from '../explore/SeverityBadge.tsx'
import { PAIRING_MEANING } from '../explore/PairingRow.tsx'
import type { DrugPairings, FoodWarning } from './checkMeds.ts'

export const NOT_EXHAUSTIVE = "Our dataset is not exhaustive. Ask your pharmacist if you're unsure."

/** Copy and the printed header say this in the same words. */
export const notCheckedLine = (names: string[]) =>
  `Not checked (not in our dataset): ${names.join(', ')}.`

/** The screen and Copy say this in the same words. */
const noFoodsSentence = (subject: string) =>
  `No Foods to watch in our dataset for ${subject}. ${NOT_EXHAUSTIVE}`
export const noFoodsLine = (names: string[]) => noFoodsSentence(names.join(', '))

export type FoodWarningsTextOptions = {
  covered?: string
  notChecked?: string[]
  noFoodNames?: string[]
  /** Helpful pairings for the Medications covered: listed last, never under a Severity heading. */
  helps?: DrugPairings[]
  /** Name of the Drug class an inherited pairing comes from; the screen's "Applies to" line. */
  inheritedName?: (id: string) => string | undefined
}

/** Plain-text Foods to watch for the clipboard: the same Severity groups Print shows, no links. */
export function foodWarningsToText(
  warnings: FoodWarning[],
  date: string,
  {
    covered,
    notChecked = [],
    noFoodNames = [],
    helps = [],
    inheritedName,
  }: FoodWarningsTextOptions,
): string {
  const head =
    `Foods to watch, ${date}. Informational only, not medical advice.` +
    (covered ? `\nMedications covered: ${covered}.` : '') +
    (notChecked.length
      ? `\n${notCheckedLine(notChecked)}\nBeing missing here doesn't mean it's safe; ask your pharmacist.`
      : '')
  const helpsText = helps.length
    ? [
        [
          'Helps to take with',
          PAIRING_MEANING,
          ...helps.flatMap(({ drug, pairings }) =>
            pairings.map((p) => {
              const owner = p.inheritedFrom && inheritedName?.(p.inheritedFrom)
              return (
                `- ${drug.name} with ${p.food.name}.` +
                (owner ? ` Applies to ${owner}.` : '') +
                ` What the source says: ${p.pairing.advice}`
              )
            }),
          ),
        ].join('\n'),
      ]
    : []
  if (!warnings.length) {
    if (covered) {
      return [head, noFoodsSentence('the medications covered'), ...helpsText].join('\n\n')
    }
    return notChecked.length
      ? [head, ...helpsText].join('\n\n')
      : `${head}\n\nAdd medications to see which foods to watch.`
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
  return [
    head,
    ...groups,
    ...(noFoodNames.length ? [noFoodsLine(noFoodNames)] : []),
    ...helpsText,
  ].join('\n\n')
}

/** "Can I have…?" answer for the clipboard: the Foods to watch text with the Food named and the disclaimer once. */
export function foodCheckToText(
  food: string,
  warnings: FoodWarning[],
  date: string,
  options: FoodWarningsTextOptions,
): string {
  const [head, ...rest] = foodWarningsToText(warnings, date, options).split('\n\n')
  const body = [head, `Food: ${food}`, ...rest].join('\n\n')
  return body.includes(NOT_EXHAUSTIVE) ? body : `${body}\n\n${NOT_EXHAUSTIVE}`
}
