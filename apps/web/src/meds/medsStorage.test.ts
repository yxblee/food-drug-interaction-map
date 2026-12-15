import { describe, expect, it } from 'vite-plus/test'
import {
  BRANDS_KEY,
  MEDS_KEY,
  NOT_CHECKED_KEY,
  VISIT_KEY,
  isNewSince,
  recordVisit,
  loadBrands,
  loadMeds,
  loadNotChecked,
  saveBrands,
  saveMeds,
  saveNotChecked,
} from './medsStorage.ts'

function fake(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  }
}
const known = (id: string) => ['warfarin', 'simvastatin'].includes(id)

describe('medsStorage', () => {
  it('loads known ids, drops unknown ones and dedupes', () => {
    const s = fake({ [MEDS_KEY]: JSON.stringify(['warfarin', 'gone', 'warfarin', 'simvastatin']) })
    expect(loadMeds(s, known)).toEqual({ ids: ['warfarin', 'simvastatin'], dropped: ['gone'] })
  })
  it('survives missing, corrupt and wrongly-shaped data', () => {
    expect(loadMeds(fake(), known)).toEqual({ ids: [], dropped: [] })
    expect(loadMeds(fake({ [MEDS_KEY]: '{not json' }), known)).toEqual({ ids: [], dropped: [] })
    expect(loadMeds(fake({ [MEDS_KEY]: '{"a":1}' }), known)).toEqual({ ids: [], dropped: [] })
    expect(loadMeds(fake({ [MEDS_KEY]: '[1, null, "warfarin"]' }), known)).toEqual({
      ids: ['warfarin'],
      dropped: [],
    })
  })
  it('saves a list and removes the key when empty', () => {
    const s = fake()
    saveMeds(s, ['warfarin'])
    expect(s.m.get(MEDS_KEY)).toBe('["warfarin"]')
    saveMeds(s, [])
    expect(s.m.has(MEDS_KEY)).toBe(false)
  })
  it('keeps not-checked names under their own key, leaving the id list untouched', () => {
    const s = fake()
    saveMeds(s, ['warfarin'])
    saveNotChecked(s, ['Eliquis'])
    expect(s.m.get(MEDS_KEY)).toBe('["warfarin"]')
    expect(s.m.get(NOT_CHECKED_KEY)).toBe('["Eliquis"]')
    expect(loadNotChecked(s)).toEqual(['Eliquis'])
    saveNotChecked(s, [])
    expect(s.m.has(NOT_CHECKED_KEY)).toBe(false)
  })
  it('survives missing, corrupt and wrongly-shaped not-checked data', () => {
    expect(loadNotChecked(fake())).toEqual([])
    expect(loadNotChecked(fake({ [NOT_CHECKED_KEY]: '{not json' }))).toEqual([])
    expect(loadNotChecked(fake({ [NOT_CHECKED_KEY]: '{"a":1}' }))).toEqual([])
    expect(loadNotChecked(fake({ [NOT_CHECKED_KEY]: '[1, " Eliquis ", "", "Eliquis"]' }))).toEqual([
      'Eliquis',
    ])
  })
  it('keeps Brand names under their own key and tolerates corrupt or legacy data', () => {
    const s = fake()
    saveMeds(s, ['warfarin'])
    saveBrands(s, { warfarin: 'Coumadin' })
    expect(s.m.get(MEDS_KEY)).toBe('["warfarin"]')
    expect(loadBrands(s)).toEqual({ warfarin: 'Coumadin' })
    saveBrands(s, {})
    expect(s.m.has(BRANDS_KEY)).toBe(false)
    expect(loadBrands(fake())).toEqual({})
    expect(loadBrands(fake({ [BRANDS_KEY]: '{not json' }))).toEqual({})
    expect(loadBrands(fake({ [BRANDS_KEY]: '["a"]' }))).toEqual({})
    expect(loadBrands(fake({ [BRANDS_KEY]: '{"a":"X","b":1,"c":" "}' }))).toEqual({ a: 'X' })
  })
})

describe('New since the last visit', () => {
  it('marks nothing on a first visit', () => {
    expect(isNewSince('2026-12-01', null)).toBe(false)
  })
  it('marks an Interaction reviewed after the previous visit, not before or on the same day', () => {
    expect(isNewSince('2026-12-10', '2026-12-05')).toBe(true)
    expect(isNewSince('2026-12-01', '2026-12-05')).toBe(false)
    expect(isNewSince('2026-12-05', '2026-12-05')).toBe(false)
  })
  it('marks nothing when the Interaction has no review date', () => {
    expect(isNewSince(undefined, '2026-12-05')).toBe(false)
  })

  it('a first visit has no previous visit, and is remembered', () => {
    const s = fake()
    expect(recordVisit(s, '2026-12-15')).toBeNull()
    expect(s.m.get(VISIT_KEY)).toBe('{"previous":null,"last":"2026-12-15"}')
  })
  it('a reload on the same day keeps the marks; a later day moves them on', () => {
    const s = fake({
      [VISIT_KEY]: '{"previous":"2026-12-01","last":"2026-12-10"}',
    })
    expect(recordVisit(s, '2026-12-10')).toBe('2026-12-01')
    expect(recordVisit(s, '2026-12-10')).toBe('2026-12-01')
    expect(recordVisit(s, '2026-12-15')).toBe('2026-12-10')
    expect(recordVisit(s, '2026-12-15')).toBe('2026-12-10')
  })
  it('treats corrupt data as a first visit and never throws when storage fails', () => {
    expect(recordVisit(fake({ [VISIT_KEY]: '{nope' }), '2026-12-15')).toBeNull()
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full')
      },
    }
    expect(recordVisit(broken, '2026-12-15')).toBeNull()
  })
})
