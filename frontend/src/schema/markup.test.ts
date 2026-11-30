// Inline markup in one-line form texts: shared vectors (spec/markup/inline.json), also run by
// pytest (backend/tests/test_markup.py).
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { hasInline, type InlineRun, parseInline, stripInline, toInline } from './markup'
import { joinText } from './texts'

interface Case {
  name: string
  in: string
  runs: InlineRun[]
  plain: string
}

const { cases } = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../../spec/markup/inline.json'), 'utf8'),
) as { cases: Case[] }

describe('inline markup vectors', () => {
  for (const c of cases) {
    it(c.name, () => {
      expect(parseInline(c.in)).toEqual(c.runs)
      expect(stripInline(c.in)).toBe(c.plain)
      expect(hasInline(c.in)).toBe(c.runs.some((r) => r.b || r.i))
    })
  }
})

describe('toInline', () => {
  it('round-trips parsed runs', () => {
    for (const c of cases) if (c.runs.some((r) => r.b || r.i)) expect(toInline(parseInline(c.in))).toBe(c.in)
  })
  it('keeps edge spaces outside the markers', () => {
    expect(toInline([{ text: 'Your' }, { text: ' full ', b: true }, { text: 'name' }])).toBe('Your **full** name')
  })
  it('merges neighbours with the same marks', () => {
    expect(toInline([{ text: 'Im', b: true }, { text: 'portant', b: true }])).toBe('**Important**')
  })
})

describe('plain-text slots', () => {
  it('joinText drops the markup', () => {
    expect(joinText('**Full** name', '*ނަން*')).toBe('Full name / ނަން')
  })
})
