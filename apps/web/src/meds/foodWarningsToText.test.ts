import { describe, expect, it } from 'vite-plus/test'
import type { GraphInteraction, GraphNode } from '@fdi/schema'
import type { DrugPairings, FoodWarning } from './checkMeds.ts'
import { foodCheckToText, foodWarningsToText } from './foodWarningsToText.ts'

const node = (kind: GraphNode['kind'], name: string): GraphNode => ({
  kind,
  id: name.toLowerCase(),
  name,
  aliases: [],
  group: false,
})
const warning = (
  food: string,
  severity: GraphInteraction['severity'],
  drug: string,
  advice: string,
): FoodWarning => ({
  food: node('food', food),
  severity,
  affected: [
    {
      drug: node('drug', drug),
      interaction: {
        id: `${food}--${drug}`,
        food: food.toLowerCase(),
        drug: drug.toLowerCase(),
        mechanisms: [],
        severity,
        effect: 'increases',
        summary: '',
        advice,
        citations: [],
      },
    },
  ],
})

const helpsOf = (drug: string, food: string, advice: string): DrugPairings[] => [
  {
    drug: node('drug', drug),
    pairings: [
      {
        food: node('food', food),
        pairing: {
          id: `${food}--${drug}`,
          food: food.toLowerCase(),
          drug: drug.toLowerCase(),
          mechanisms: [],
          summary: 'Summary.',
          advice,
          citations: [],
          status: 'approved',
          source: 'curated',
          reviewed_at: '2026-11-17',
        },
      },
    ],
  },
]

describe('foodWarningsToText Helpful pairings', () => {
  const helps = helpsOf('Metformin', 'A meal', 'Take with a meal.')
  const section = [
    'Helps to take with',
    'Reported by the Sources. Not a warning. Ask your pharmacist or doctor about your own medicines.',
    '- Metformin with A meal. What the source says: Take with a meal.',
  ].join('\n')

  it('adds the section after the Severity groups, with no Severity word on its lines', () => {
    const rows = [warning('Alcohol', 'avoid', 'Warfarin', 'Skip it.')]
    const text = foodWarningsToText(rows, 'today', { covered: 'Metformin, Warfarin', helps })
    expect(text.endsWith(`\n\n${section}`)).toBe(true)
    expect(text.indexOf('Avoid')).toBeLessThan(text.indexOf('Helps to take with'))
    expect(text.slice(text.indexOf('Helps to take with'))).not.toMatch(/Avoid|Monitor|Caution/)
  })

  it('with only Helpful pairings still says there are no Foods to watch, then lists them', () => {
    const text = foodWarningsToText([], 'today', { covered: 'Metformin', helps })
    expect(text).toContain('No Foods to watch in our dataset for the medications covered.')
    expect(text.endsWith(`\n\n${section}`)).toBe(true)
  })

  it('names the Drug class an inherited pairing comes from, as the screen does', () => {
    const inherited: DrugPairings[] = [
      {
        ...helps[0],
        pairings: [{ ...helps[0].pairings[0], inheritedFrom: 'statins' }],
      },
    ]
    const names: Record<string, string> = { statins: 'Statins' }
    const text = foodWarningsToText([], 'today', {
      covered: 'Metformin',
      helps: inherited,
      inheritedName: (id) => names[id],
    })
    expect(
      text.endsWith(
        '- Metformin with A meal. Applies to Statins. What the source says: Take with a meal.',
      ),
    ).toBe(true)
  })

  it('leaves out the class line when the class is unknown or the pairing is not inherited', () => {
    const inherited: DrugPairings[] = [
      { ...helps[0], pairings: [{ ...helps[0].pairings[0], inheritedFrom: 'nope' }] },
    ]
    const text = foodWarningsToText([], 'today', {
      covered: 'Metformin',
      helps: inherited,
      inheritedName: () => undefined,
    })
    expect(text).not.toContain('Applies to')
    expect(text.endsWith(`\n\n${section}`)).toBe(true)
  })

  it('copies a direct pairing byte-for-byte as before, whether or not names are supplied', () => {
    const exact = [
      'Foods to watch, today. Informational only, not medical advice.\nMedications covered: Metformin.',
      "No Foods to watch in our dataset for the medications covered. Our dataset is not exhaustive. Ask your pharmacist if you're unsure.",
      section,
    ].join('\n\n')
    const opts = { covered: 'Metformin', helps }
    expect(foodWarningsToText([], 'today', opts)).toBe(exact)
    expect(foodWarningsToText([], 'today', { ...opts, inheritedName: () => 'Statins' })).toBe(exact)
  })

  it('without Helpful pairings copies exactly as before', () => {
    const rows = [warning('Alcohol', 'avoid', 'Warfarin', 'Skip it.')]
    expect(foodWarningsToText(rows, 'today', { helps: [] })).toBe(
      foodWarningsToText(rows, 'today', {}),
    )
  })
})

describe('foodWarningsToText byte-exact list shapes', () => {
  const HEAD = 'Foods to watch, today. Informational only, not medical advice.'
  const MEANING =
    'Reported by the Sources. Not a warning. Ask your pharmacist or doctor about your own medicines.'
  const NOT_CHECKED = [
    'Not checked (not in our dataset): Eliquis.',
    "Being missing here doesn't mean it's safe; ask your pharmacist.",
  ].join('\n')
  const helps = helpsOf('Metformin', 'A meal', 'Take with a meal.')

  it('warnings and Helps together: Severity groups, then Helps, nothing merged or dropped', () => {
    const rows = [
      warning('Grapefruit', 'avoid', 'Simvastatin', 'Skip it.'),
      warning('Alcohol', 'monitor', 'Warfarin', 'Keep it modest.'),
    ]
    expect(
      foodWarningsToText(rows, 'today', { covered: 'Simvastatin, Warfarin, Metformin', helps }),
    ).toBe(
      [
        HEAD + '\nMedications covered: Simvastatin, Warfarin, Metformin.',
        'Avoid\n- Grapefruit (Simvastatin). What to do: Skip it.',
        'Monitor\n- Alcohol (Warfarin). What to do: Keep it modest.',
        `Helps to take with\n${MEANING}\n- Metformin with A meal. What the source says: Take with a meal.`,
      ].join('\n\n'),
    )
  })

  it('not-checked meds alongside Helps: both named, Helps last', () => {
    expect(
      foodWarningsToText([], 'today', { covered: 'Metformin', notChecked: ['Eliquis'], helps }),
    ).toBe(
      [
        `${HEAD}\nMedications covered: Metformin.\n${NOT_CHECKED}`,
        "No Foods to watch in our dataset for the medications covered. Our dataset is not exhaustive. Ask your pharmacist if you're unsure.",
        `Helps to take with\n${MEANING}\n- Metformin with A meal. What the source says: Take with a meal.`,
      ].join('\n\n'),
    )
  })

  it('not-checked meds with Helps but no covered line still keeps the Helps', () => {
    expect(foodWarningsToText([], 'today', { covered: '', notChecked: ['Eliquis'], helps })).toBe(
      [
        `${HEAD}\n${NOT_CHECKED}`,
        `Helps to take with\n${MEANING}\n- Metformin with A meal. What the source says: Take with a meal.`,
      ].join('\n\n'),
    )
  })

  it('inherited pairing whose class name does not resolve: no "undefined", plain direct line', () => {
    const inherited: DrugPairings[] = [
      { ...helps[0], pairings: [{ ...helps[0].pairings[0], inheritedFrom: 'gone' }] },
    ]
    const text = foodWarningsToText([], 'today', {
      covered: 'Metformin',
      helps: inherited,
      inheritedName: () => undefined,
    })
    expect(text).not.toContain('undefined')
    expect(text).toBe(
      [
        HEAD + '\nMedications covered: Metformin.',
        "No Foods to watch in our dataset for the medications covered. Our dataset is not exhaustive. Ask your pharmacist if you're unsure.",
        `Helps to take with\n${MEANING}\n- Metformin with A meal. What the source says: Take with a meal.`,
      ].join('\n\n'),
    )
  })
})

describe('foodWarningsToText', () => {
  it('names the Medications covered under the date line', () => {
    const rows = [warning('Alcohol', 'avoid', 'Metronidazole', 'Do not drink.')]
    expect(
      foodWarningsToText(rows, 'today', { covered: 'Metronidazole, Warfarin' }).split('\n')[1],
    ).toBe('Medications covered: Metronidazole, Warfarin.')
  })

  it('opens with the date and disclaimer, then lists Severity groups in order', () => {
    const text = foodWarningsToText(
      [
        warning('Alcohol', 'monitor', 'Warfarin', 'Keep it modest.'),
        warning('Grapefruit', 'avoid', 'Simvastatin', 'Skip it.'),
      ],
      'November 18, 2026',
      {},
    )
    expect(text).toBe(
      [
        'Foods to watch, November 18, 2026. Informational only, not medical advice.',
        '',
        'Avoid',
        '- Grapefruit (Simvastatin). What to do: Skip it.',
        '',
        'Monitor',
        '- Alcohol (Warfarin). What to do: Keep it modest.',
      ].join('\n'),
    )
  })

  it('says to add medications when there is nothing to copy', () => {
    expect(foodWarningsToText([], 'November 18, 2026', {})).toBe(
      'Foods to watch, November 18, 2026. Informational only, not medical advice.\n\nAdd medications to see which foods to watch.',
    )
  })

  it('names the not-checked entries right after the Medications covered', () => {
    const rows = [warning('Alcohol', 'avoid', 'Metronidazole', 'Do not drink.')]
    expect(
      foodWarningsToText(rows, 'today', {
        covered: 'Metronidazole',
        notChecked: ['Eliquis', 'Zzyzxine'],
      })
        .split('\n')
        .slice(1, 4),
    ).toEqual([
      'Medications covered: Metronidazole.',
      'Not checked (not in our dataset): Eliquis, Zzyzxine.',
      "Being missing here doesn't mean it's safe; ask your pharmacist.",
    ])
  })

  it('has no not-checked line when every entry was checked', () => {
    expect(
      foodWarningsToText([], 'today', { covered: 'Metronidazole', notChecked: [] }),
    ).not.toContain('Not checked')
  })

  it('names not-checked entries when there are no Medications at all', () => {
    expect(foodWarningsToText([], 'today', { covered: '', notChecked: ['Eliquis'] })).toBe(
      "Foods to watch, today. Informational only, not medical advice.\nNot checked (not in our dataset): Eliquis.\nBeing missing here doesn't mean it's safe; ask your pharmacist.",
    )
  })

  it('pins the full all-none text when Medications are covered and none has Foods to watch', () => {
    expect(foodWarningsToText([], 'today', { covered: 'Metformin' })).toBe(
      "Foods to watch, today. Informational only, not medical advice.\nMedications covered: Metformin.\n\nNo Foods to watch in our dataset for the medications covered. Our dataset is not exhaustive. Ask your pharmacist if you're unsure.",
    )
  })

  it('says so when the Medications covered have no Foods to watch', () => {
    expect(
      foodWarningsToText([], 'today', { covered: 'Metformin', notChecked: ['Eliquis'] }),
    ).toContain(
      "\n\nNo Foods to watch in our dataset for the medications covered. Our dataset is not exhaustive. Ask your pharmacist if you're unsure.",
    )
  })

  it("names Medications with no Foods to watch after the Severity groups, in the screen's words", () => {
    const rows = [warning('Alcohol', 'avoid', 'Metronidazole', 'Do not drink.')]
    expect(
      foodWarningsToText(rows, 'today', {
        covered: 'Metronidazole, Metformin, Eliquis',
        notChecked: [],
        noFoodNames: ['Metformin', 'Eliquis'],
      })
        .split('\n\n')
        .slice(2),
    ).toEqual([
      "No Foods to watch in our dataset for Metformin, Eliquis. Our dataset is not exhaustive. Ask your pharmacist if you're unsure.",
    ])
  })

  it('leaves the all-none text unchanged even when names are passed', () => {
    expect(
      foodWarningsToText([], 'today', {
        covered: 'Metformin',
        notChecked: [],
        noFoodNames: ['Metformin'],
      }),
    ).toBe(foodWarningsToText([], 'today', { covered: 'Metformin' }))
  })
})

describe('foodCheckToText', () => {
  const opts = { covered: 'Sildenafil' }
  it('names the Food, the Severity group, the advice and the disclaimer', () => {
    const text = foodCheckToText(
      'Grapefruit',
      [warning('Grapefruit', 'caution', 'Sildenafil', 'Be careful.')],
      'May 1',
      opts,
    )
    expect(text).toContain('Informational only, not medical advice.')
    expect(text).toContain('Food: Grapefruit')
    expect(text).toContain('- Grapefruit (Sildenafil). What to do: Be careful.')
    expect(text).toContain("Our dataset is not exhaustive. Ask your pharmacist if you're unsure.")
    expect(text.indexOf('Food: Grapefruit')).toBeLessThan(text.indexOf('What to do'))
  })
  it('still names the Food and the disclaimer with no warnings, once', () => {
    const text = foodCheckToText('Grapefruit', [], 'May 1', opts)
    expect(text).toContain('Food: Grapefruit')
    expect(text.match(/not exhaustive/g)).toHaveLength(1)
  })
  it('lists a Helpful pairing without a Severity heading', () => {
    const text = foodCheckToText('A meal', [], 'May 1', {
      covered: 'Metformin',
      helps: helpsOf('Metformin', 'A meal', 'Take with food.'),
    })
    expect(text).toContain('Food: A meal')
    expect(text).toContain('Helps to take with')
    expect(text).not.toMatch(/Avoid|Caution|Monitor/)
  })
})
