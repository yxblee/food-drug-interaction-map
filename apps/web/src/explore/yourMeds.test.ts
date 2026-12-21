import { describe, expect, it } from 'vite-plus/test'
import type { GraphInteraction, GraphNode } from '@fdi/schema'
import { buildIndex } from '@fdi/schema/domain'
import { checkFood } from '../meds/checkMeds.ts'
import { yourMedsByRow } from './yourMeds.ts'

const node = (kind: GraphNode['kind'], id: string, extra: Partial<GraphNode> = {}): GraphNode => ({
  kind,
  id,
  name: id[0].toUpperCase() + id.slice(1),
  aliases: [],
  group: false,
  ...extra,
})
const ia = (food: string, drug: string): GraphInteraction => ({
  id: `${food}--${drug}`,
  food,
  drug,
  mechanisms: ['m'],
  severity: 'caution',
  effect: 'increases',
  summary: '',
  advice: '',
  citations: [],
})
const nodes = [
  node('food', 'citrus', { group: true }),
  node('food', 'grapefruit', { parent: 'citrus' }),
  node('drug', 'statins', { group: true }),
  node('drug', 'simvastatin', { parent: 'statins' }),
  node('drug', 'atorvastatin', { parent: 'statins' }),
  node('drug', 'warfarin'),
]
const rows = (ixs: GraphInteraction[], meds: string[]) =>
  yourMedsByRow(checkFood(buildIndex(nodes, ixs), 'grapefruit', meds))

describe('yourMedsByRow', () => {
  it('marks a Direct row with no names, since the row already names the Drug', () => {
    const m = rows([ia('grapefruit', 'simvastatin'), ia('grapefruit', 'warfarin')], ['simvastatin'])
    expect([...m]).toEqual([['grapefruit--simvastatin', []]])
  })

  it('names the listed members of a Drug class row, alphabetically', () => {
    const m = rows([ia('grapefruit', 'statins')], ['simvastatin', 'warfarin', 'atorvastatin'])
    expect([...m]).toEqual([['grapefruit--statins', ['Atorvastatin', 'Simvastatin']]])
  })

  it('marks only the Direct row where it takes the place of the Food group one', () => {
    const m = rows([ia('citrus', 'simvastatin'), ia('grapefruit', 'simvastatin')], ['simvastatin'])
    expect([...m.keys()]).toEqual(['grapefruit--simvastatin'])
  })

  it('marks nothing for an empty list', () => {
    expect(rows([ia('grapefruit', 'simvastatin')], []).size).toBe(0)
  })
})
