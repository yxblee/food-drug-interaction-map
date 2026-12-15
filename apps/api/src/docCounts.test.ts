import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { readDataDir } from './db/build.ts'

const root = join(import.meta.dirname, '../../..')
const approvedCount = readDataDir(join(root, 'data')).interactions.filter(
  (f) => (f.data as { status?: string }).status === 'approved',
).length

// Matches "148 Approved Interactions", "148 hand-written Approved Interactions" and "148 approved cited interactions" wording in PRODUCT.md and README.md.
const statedCounts = (file: string) =>
  [
    ...readFileSync(join(root, file), 'utf8').matchAll(
      /\b(\d+) (?:hand-written )?[Aa]pproved (?:cited )?[Ii]nteractions\b/g,
    ),
  ].map((m) => Number(m[1]))

describe('Approved Interaction counts in docs', () => {
  it('finds approved Interactions in data/', () => {
    expect(approvedCount).toBeGreaterThan(0)
  })
  it.each([
    ['PRODUCT.md (Dataset and Sources lines)', 'PRODUCT.md'],
    ['README.md (status and data lines)', 'README.md'],
  ])('%s states the Approved count', (_, file) => {
    const counts = statedCounts(file)
    expect(counts).toHaveLength(2)
    expect(counts).toEqual([approvedCount, approvedCount])
  })
})
