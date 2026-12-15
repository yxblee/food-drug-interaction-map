import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { readDataDir } from './db/build.ts'

// Counts Approved Interactions in data/ and checks every "N Approved Interactions" statement in the docs.
const root = join(import.meta.dirname, '../../..')
const approved = readDataDir(join(root, 'data')).interactions.filter(
  (f) => (f.data as { status?: string }).status === 'approved',
).length

const statedCounts = (file: string) =>
  [
    ...readFileSync(join(root, file), 'utf8').matchAll(
      /\b(\d+) (?:hand-written )?[Aa]pproved (?:cited )?[Ii]nteractions\b/g,
    ),
  ].map((m) => Number(m[1]))

describe('Approved Interaction counts in docs', () => {
  it('finds approved Interactions in data/', () => {
    expect(approved).toBeGreaterThan(0)
  })
  it('PRODUCT.md states the Dataset and Evidence counts', () => {
    const counts = statedCounts('PRODUCT.md')
    expect(counts).toHaveLength(2)
    expect(counts).toEqual([approved, approved])
  })
  it('README.md states the count in its status and data lines', () => {
    const counts = statedCounts('README.md')
    expect(counts).toHaveLength(2)
    expect(counts).toEqual([approved, approved])
  })
})
