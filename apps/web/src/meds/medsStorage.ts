export const MEDS_KEY = 'fdi:meds'

export function loadMeds(
  storage: Pick<Storage, 'getItem'>,
  known: (id: string) => boolean,
): { ids: string[]; dropped: string[] } {
  let raw: unknown
  try {
    raw = JSON.parse(storage.getItem(MEDS_KEY) ?? '[]')
  } catch {
    raw = []
  }
  const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
  const unique = [...new Set(list)]
  return { ids: unique.filter(known), dropped: unique.filter((id) => !known(id)) }
}

export function saveMeds(storage: Pick<Storage, 'setItem' | 'removeItem'>, ids: string[]): void {
  if (ids.length) storage.setItem(MEDS_KEY, JSON.stringify(ids))
  else storage.removeItem(MEDS_KEY)
}

/** Names the Dataset doesn't know, kept only to remind the person they were not checked. Never sent to the API. */
export const NOT_CHECKED_KEY = 'fdi:meds:not-checked'

export function loadNotChecked(storage: Pick<Storage, 'getItem'>): string[] {
  let raw: unknown
  try {
    raw = JSON.parse(storage.getItem(NOT_CHECKED_KEY) ?? '[]')
  } catch {
    raw = []
  }
  const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
  return [...new Set(list.map((x) => x.trim()).filter(Boolean))]
}

export function saveNotChecked(
  storage: Pick<Storage, 'setItem' | 'removeItem'>,
  names: string[],
): void {
  if (names.length) storage.setItem(NOT_CHECKED_KEY, JSON.stringify(names))
  else storage.removeItem(NOT_CHECKED_KEY)
}

/** The Brand name a medicine was added by (id -> name), so the chip can echo it. Display only. */
export const BRANDS_KEY = 'fdi:meds:brands'

export function loadBrands(storage: Pick<Storage, 'getItem'>): Record<string, string> {
  let raw: unknown
  try {
    raw = JSON.parse(storage.getItem(BRANDS_KEY) ?? '{}')
  } catch {
    return {}
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return Object.fromEntries(
    Object.entries(raw).filter(
      (e): e is [string, string] => typeof e[1] === 'string' && e[1].trim() !== '',
    ),
  )
}

export function saveBrands(
  storage: Pick<Storage, 'setItem' | 'removeItem'>,
  brands: Record<string, string>,
): void {
  if (Object.keys(brands).length) storage.setItem(BRANDS_KEY, JSON.stringify(brands))
  else storage.removeItem(BRANDS_KEY)
}

/** `{previous, last}` ISO dates of My meds visits, on this device only. A visit is a calendar day. */
export const VISIT_KEY = 'fdi:meds:visit'

/** True when the Interaction was reviewed strictly after the previous visit. A first visit (null) marks nothing. */
export function isNewSince(reviewedAt: string | undefined, previous: string | null): boolean {
  return !!reviewedAt && !!previous && reviewedAt > previous
}

/**
 * Records a visit on `today` (ISO date) and returns the previous visit the marks are measured from.
 * A reload or return on the same day keeps the same previous visit, so marks never vanish mid-visit;
 * the first visit on a later day moves it to the day last seen.
 */
export function recordVisit(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  today: string,
): string | null {
  let saved: { previous: string | null; last: string } | null = null
  try {
    const raw: unknown = JSON.parse(storage.getItem(VISIT_KEY) ?? 'null')
    const o = raw as { previous?: unknown; last?: unknown } | null
    if (o && typeof o.last === 'string')
      saved = {
        previous: typeof o.previous === 'string' ? o.previous : null,
        last: o.last,
      }
  } catch {
    saved = null
  }
  const previous = !saved ? null : saved.last < today ? saved.last : saved.previous
  try {
    storage.setItem(
      VISIT_KEY,
      JSON.stringify({
        previous,
        last: saved && saved.last > today ? saved.last : today,
      }),
    )
  } catch {
    // storage full or blocked: the marks still show for this visit
  }
  return previous
}
