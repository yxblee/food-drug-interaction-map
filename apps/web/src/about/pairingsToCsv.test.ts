import { describe, expect, it } from 'vite-plus/test'
import type { GraphNode, GraphPayload, Pairing } from '@fdi/schema'
import { pairingsCsvFileName, pairingsToCsv } from './pairingsToCsv.ts'

const node = (kind: GraphNode['kind'], id: string, name = id, group = false): GraphNode => ({
  kind,
  id,
  name,
  aliases: [],
  group,
})
const pairing = (over: Partial<Pairing>): Pairing => ({
  id: 'a--b',
  food: 'meal',
  drug: 'metformin',
  mechanisms: ['gi-upset'],
  summary: 'Eases stomach upset.',
  advice: 'Take it with a meal.',
  citations: [{ type: 'label', title: 'Label', url: 'https://dailymed.example/1' }],
  status: 'approved',
  source: 'curated',
  reviewed_at: '2026-10-08',
  ...over,
})
const graph = (pairings: Pairing[], reviewedAt: string | null = '2026-10-08') =>
  ({
    version: 'v',
    stats: { reviewedAt, citationTypes: ['label'] },
    nodes: [
      node('drug', 'metformin', 'Metformin'),
      node('drug', 'biguanides', 'Biguanides', true),
      node('food', 'meal', 'A meal'),
      node('mechanism', 'gi-upset', 'Less stomach upset'),
      node('mechanism', 'absorption', 'Better absorption'),
    ],
    interactions: [],
    pairings,
  }) satisfies GraphPayload

const lines = (csv: string) => csv.split('\r\n')

describe('pairingsToCsv', () => {
  it('starts with a note that says pairings are not warnings, then the header row', () => {
    const [note, header] = lines(pairingsToCsv(graph([pairing({})])))
    expect(note).toContain('Helpful pairings')
    expect(note).toContain('not medical advice')
    expect(note).toContain('Absence from this file does not mean')
    expect(header).toBe('Drug,Food,Mechanisms,Summary,Advice,Reviewed,Citation URLs')
  })

  it('writes one row per pairing using recorded names', () => {
    const rows = lines(pairingsToCsv(graph([pairing({})]))).filter(Boolean)
    expect(rows).toHaveLength(3)
    expect(rows[2]).toBe(
      'Metformin,A meal,Less stomach upset,Eases stomach upset.,Take it with a meal.,2026-10-08,https://dailymed.example/1',
    )
  })

  it('keeps a Drug class pairing under the class name as recorded', () => {
    const rows = lines(pairingsToCsv(graph([pairing({ drug: 'biguanides' })]))).filter(Boolean)
    expect(rows[2]!.startsWith('Biguanides,A meal,')).toBe(true)
  })

  it('joins several Mechanisms with "; " and several Citation URLs with a space', () => {
    const row = lines(
      pairingsToCsv(
        graph([
          pairing({
            mechanisms: ['gi-upset', 'absorption'],
            citations: [
              { type: 'label', title: 'A', url: 'https://a.example/' },
              { type: 'review', title: 'B', url: 'https://b.example/' },
            ],
          }),
        ]),
      ),
    )[2]!
    expect(row).toContain('Less stomach upset; Better absorption')
    expect(row.endsWith('https://a.example/ https://b.example/')).toBe(true)
  })

  it('quotes commas, double quotes and newlines per RFC 4180', () => {
    const csv = pairingsToCsv(graph([pairing({ advice: 'Take it, "with" food.\nDaily.' })]))
    expect(csv).toContain('"Take it, ""with"" food.\nDaily."')
    expect(lines(csv).filter(Boolean)).toHaveLength(3)
  })

  it('has a note and header but no rows for an empty list', () => {
    expect(lines(pairingsToCsv(graph([]))).filter(Boolean)).toHaveLength(2)
  })
})

describe('pairingsCsvFileName', () => {
  it('carries the Dataset reviewed date', () => {
    expect(pairingsCsvFileName(graph([], '2026-10-08'))).toBe(
      'food-drug-helpful-pairings-2026-10-08.csv',
    )
  })
  it('omits the date when there is none', () => {
    expect(pairingsCsvFileName(graph([], null))).toBe('food-drug-helpful-pairings.csv')
  })
})

describe('pairingsToCsv formula guard', () => {
  it('neutralises a formula-like Advice cell', () => {
    const csv = pairingsToCsv(graph([pairing({ advice: '@cmd' })]))
    expect(lines(csv)[2]).toBe(
      "Metformin,A meal,Less stomach upset,Eases stomach upset.,'@cmd,2026-10-08,https://dailymed.example/1",
    )
  })
})
