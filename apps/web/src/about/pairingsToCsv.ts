import type { GraphPayload } from '@fdi/schema'
import { cell } from './interactionsToCsv.ts'

const NOTE =
  'Approved Helpful pairings from the Food-Drug Interaction Map: foods that can help when taken with a drug. These are not warnings. Absence from this file does not mean a combination is safe. Informational only, not medical advice.'
const HEADER = ['Drug', 'Food', 'Mechanisms', 'Summary', 'Advice', 'Reviewed', 'Citation URLs']

/**
 * The Approved Helpful pairings as CSV text, one row per recorded pairing (Drug class and Food
 * group names as recorded, not expanded). Same quoting and joins as the Interactions CSV, which
 * never holds pairings (ADR 0005).
 */
export function pairingsToCsv(graph: GraphPayload): string {
  const names = new Map(graph.nodes.map((n) => [`${n.kind}:${n.id}`, n.name]))
  const name = (kind: string, id: string) => names.get(`${kind}:${id}`) ?? id
  const rows = graph.pairings.map((p) => [
    name('drug', p.drug),
    name('food', p.food),
    p.mechanisms.map((m) => name('mechanism', m)).join('; '),
    p.summary,
    p.advice,
    p.reviewed_at ?? '',
    p.citations.map((c) => c.url).join(' '),
  ])
  return [[NOTE], HEADER, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

export function pairingsCsvFileName(graph: GraphPayload): string {
  const d = graph.stats.reviewedAt
  return `food-drug-helpful-pairings${d ? `-${d}` : ''}.csv`
}
