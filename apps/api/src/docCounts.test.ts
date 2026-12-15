import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { readDataDir } from './db/build.ts'

const root = join(import.meta.dirname, '../../..')
const approvedCount = readDataDir(join(root, 'data')).interactions.filter(
  (record) => (record.data as { status?: string }).status === 'approved',
).length

// Matches "N Approved Interactions" with the hand-written and cited variants the docs use today.
const statedCounts = (file: string) =>
  [
    ...readFileSync(join(root, file), 'utf8').matchAll(
      /\b(\d+) (?:hand-written )?[Aa]pproved (?:cited )?[Ii]nteractions\b/g,
    ),
  ].map((m) => Number(m[1]))

describe('Approved Interaction counts in docs', () => {
  it('finds Approved Interactions in data/', () => {
    expect(approvedCount).toBeGreaterThan(0)
  })
  it.each([
    ['PRODUCT.md (Capabilities and Constraints; Evidence on Hand)', 'PRODUCT.md'],
    ['README.md (status and data lines)', 'README.md'],
  ])('%s states the Approved count', (_, file) => {
    const counts = statedCounts(file)
    expect(counts).toHaveLength(2)
    expect(counts).toEqual([approvedCount, approvedCount])
  })
})
