// The two parts of a form text: shared vectors (spec/bilingual/split.json), also run by
// backend/tests/test_bilingual_split.py (app/schemas/bilingual.py).
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { parseForm } from '.'
import { dhivehiOnly, plainField, settlePair, splitPair, withDv } from './text-parts'
import { isPair, joinText, labelText, leadText } from './texts'

interface Vectors {
  split: { text: string; expect: { text: string; dv: string } | null }[]
  settle: { text: string; expect: { text: string; dv: string } | null }[]
  migrate: { name: string; form: unknown; expect: unknown }[]
  settleSaved: { name: string; form: unknown; expect: unknown }[]
}

const vectors = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../../spec/bilingual/split.json'), 'utf8'),
) as Vectors

describe('splitPair (shared vectors)', () => {
  for (const v of vectors.split)
    it(JSON.stringify(v.text).slice(0, 40), () => {
      expect(splitPair(v.text)).toEqual(v.expect)
    })
})

describe('settlePair (shared vectors)', () => {
  for (const v of vectors.settle)
    it(JSON.stringify(v.text).slice(0, 40), () => {
      expect(settlePair(v.text)).toEqual(v.expect)
      if (v.expect?.text === '') expect(dhivehiOnly(v.text)).toBe(true)
    })
})

describe('drafts saved by 0.9.0 (shared vectors)', () => {
  for (const v of vectors.settleSaved)
    it(`${v.name.slice(0, 40)}: both documents parse`, () => {
      expect(parseForm(v.form).ok).toBe(true)
      expect(parseForm(v.expect).ok).toBe(true)
    })
})

describe('schemaVersion 3 upgrade (shared vectors)', () => {
  for (const v of vectors.migrate)
    it(`${v.name}: the upgraded form parses`, () => {
      expect(parseForm(v.expect).ok).toBe(true)
    })
})

describe('text parts', () => {
  it('joins both parts for plain-text slots', () => {
    expect(joinText('Yes', 'ޔާހެއް')).toBe('Yes / ޔާހެއް')
    expect(joinText('Yes', '')).toBe('Yes')
    expect(joinText(undefined, 'ޔާހެއް')).toBe('ޔާހެއް')
    expect(isPair('Yes', 'ޔާހެއް')).toBe(true)
    expect(isPair('', 'ޔާހެއް')).toBe(false)
    expect(leadText('', 'ޔާހެއް')).toBe('ޔާހެއް')
  })

  it('sets or drops a Dhivehi part', () => {
    expect(withDv({ label: 'Yes' }, 'label', 'ޔާހެއް')).toEqual({ label: 'Yes', labelDv: 'ޔާހެއް' })
    expect(withDv({ label: 'Yes', labelDv: 'ޔާހެއް' }, 'label', ' ')).toEqual({ label: 'Yes' })
  })

  it('joins a question and its options for studio lists', () => {
    const f = plainField({
      label: 'Join?',
      labelDv: 'ބައިވެރިވާނަންތަ؟',
      options: [{ value: 'yes', label: 'Yes', labelDv: 'ޔާހެއް' }],
    })
    expect(f.label).toBe('Join? / ބައިވެރިވާނަންތަ؟')
    expect(f.options[0]).toEqual({ value: 'yes', label: 'Yes / ޔާހެއް', labelDv: '' })
    // The Dhivehi parts are folded in: joining again doesn't repeat them.
    expect(labelText(f)).toBe('Join? / ބައިވެރިވާނަންތަ؟')
    expect(labelText(f.options[0])).toBe('Yes / ޔާހެއް')
  })

  it('gives an all-Dhivehi label its Dhivehi part', () => {
    expect(labelText({ label: '', labelDv: 'ނަން' })).toBe('ނަން')
    expect(plainField({ label: '', labelDv: 'ނަން' }).label).toBe('ނަން')
  })
})

describe('non-text parts (a stray saved answer)', () => {
  it('fall back instead of throwing', () => {
    const odd = [5, { a: 1 }, ['x'], true] as unknown as string[]
    for (const v of odd) {
      expect(joinText(v, 'ނަން')).toBe('ނަން')
      expect(joinText('Name', v)).toBe('Name')
      expect(leadText(v, 'ނަން')).toBe('ނަން')
      expect(leadText(v, v)).toBe('')
    }
  })
})
