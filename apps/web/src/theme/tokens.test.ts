import { describe, expect, it } from 'vite-plus/test'
import { SEVERITIES } from '@fdi/schema'
import {
  PALETTES,
  SEVERITY_COLORS,
  contrastRatio,
  mix,
  tintFor,
  type Mode,
  type TintName,
} from './tokens.ts'

const TINTS = Object.keys(PALETTES) as TintName[]
const MODES: Mode[] = ['light', 'dark']

describe('contrastRatio', () => {
  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 1)
  })
})

describe('palettes', () => {
  for (const tint of TINTS) {
    for (const mode of MODES) {
      const p = PALETTES[tint][mode]
      for (const sev of SEVERITIES) {
        it(`${tint}/${mode}: ${sev} badge text is AA (4.5:1)`, () => {
          expect(contrastRatio(SEVERITY_COLORS[sev], p.badgeBg)).toBeGreaterThanOrEqual(4.5)
        })
      }
      it(`${tint}/${mode}: ink on paper is AA`, () => {
        expect(contrastRatio(p.ink, p.paper)).toBeGreaterThanOrEqual(4.5)
      })
      it(`${tint}/${mode}: muted labels (11px), placeholders and control borders on paper and surface are AA`, () => {
        expect(contrastRatio(p.muted, p.paper)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(p.muted, p.surface)).toBeGreaterThanOrEqual(4.5)
      })
      it(`${tint}/${mode}: chip Brand name (chipMuted) on the ink-filled chip is AA`, () => {
        expect(contrastRatio(p.chipMuted, p.ink)).toBeGreaterThanOrEqual(4.5)
      })
      it(`${tint}/${mode}: button label (72% ink) on paper and surface is AA`, () => {
        // Matches --btn-label in styles.css; sRGB mix approximates the oklch one.
        for (const bg of [p.paper, p.surface]) {
          expect(contrastRatio(mix(p.ink, bg, 0.72), bg)).toBeGreaterThanOrEqual(4.5)
        }
      })
      it(`${tint}/${mode}: button label on the frost over a solid ink node is AA`, () => {
        // --frost in styles.css: 85% surface. An ink node is the hardest thing to pass behind it.
        const frost = mix(p.surface, p.ink, 0.85)
        expect(contrastRatio(mix(p.ink, frost, 0.72), frost)).toBeGreaterThanOrEqual(4.5)
      })
      it(`${tint}/${mode}: more-contrast mixes reach 7:1 text and 4.5:1 borders`, () => {
        // Matches the prefers-contrast block in styles.css (muted/btn-label 88%, line/btn-border 72%,
        // chip-muted 92% paper); sRGB mix approximates the same sRGB mix exactly, oklch not used there.
        for (const bg of [p.paper, p.surface]) {
          expect(contrastRatio(mix(p.ink, p.paper, 0.88), bg)).toBeGreaterThanOrEqual(7)
          expect(contrastRatio(mix(p.ink, p.paper, 0.72), bg)).toBeGreaterThanOrEqual(4.5)
        }
        expect(contrastRatio(mix(p.paper, p.ink, 0.92), p.ink)).toBeGreaterThanOrEqual(7)
      })
      it(`${tint}/${mode}: ink on surface is AA`, () => {
        expect(contrastRatio(p.ink, p.surface)).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})

describe('tintFor', () => {
  it('maps context to a hue only when tinted', () => {
    expect(tintFor(false, 'drug')).toBe('grey')
    expect(tintFor(true, null)).toBe('sand')
    expect(tintFor(true, 'drug')).toBe('slate')
    expect(tintFor(true, 'food')).toBe('sage')
    expect(tintFor(true, 'mechanism')).toBe('plum')
  })
})
