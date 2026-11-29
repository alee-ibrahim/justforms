import { describe, expect, it } from 'vitest'

import { loadSpecFile } from '@/logic/spec-files'
import { parseForm, type Element, type Form } from '@/schema'

import { answerShapeChanges, convertField, convertTargets, type ConvertReport, type ConvertTarget } from './convert'
import { selectionLimits } from './tree'

interface Vector {
  name: string
  field: string
  target: ConvertTarget
  form: Form
  expect: { form: Form; report: ConvertReport }
}

const spec = loadSpecFile<{ vectors: Vector[] }>('convert/vectors.json')

describe('turn into (spec/convert/vectors.json, also validated by pytest)', () => {
  for (const v of spec.vectors) {
    it(v.name, () => {
      expect(parseForm(v.form).ok).toBe(true)
      const before = JSON.stringify(v.form)
      const { form, report } = convertField(v.form, v.field, v.target)
      expect(form).toEqual(v.expect.form)
      expect(report).toEqual(v.expect.report)
      expect(parseForm(form).ok).toBe(true)
      // Pure: the input is untouched.
      expect(JSON.stringify(v.form)).toBe(before)
    })
  }
})

const f = (extra: object): Element => ({ kind: 'field', id: 'q', label: 'Q', ...extra }) as Element
const opts = [{ value: 'a', label: 'A' }]

describe('convertTargets', () => {
  it('offers only compatible types', () => {
    expect(convertTargets(f({ type: 'multi_choice', options: opts }))).toEqual(['single_choice', 'dropdown'])
    expect(convertTargets(f({ type: 'single_choice', options: opts }))).toEqual(['dropdown', 'multi_choice'])
    expect(convertTargets(f({ type: 'single_choice', display: 'dropdown', options: opts }))).toEqual([
      'single_choice',
      'multi_choice',
    ])
    expect(convertTargets(f({ type: 'short_text' }))).toEqual(['long_text', 'email', 'phone', 'id_number'])
    expect(convertTargets(f({ type: 'short_text', idPreset: 'custom' }))).toEqual([
      'short_text',
      'long_text',
      'email',
      'phone',
    ])
    for (const type of ['number', 'date', 'time', 'yes_no', 'rating', 'file', 'signature', 'hidden'])
      expect(convertTargets(f({ type }))).toEqual([])
    expect(convertTargets({ kind: 'section', id: 's', elements: [] } as Element)).toEqual([])
  })

  it('knows when new answers change shape', () => {
    expect(answerShapeChanges(f({ type: 'single_choice', options: opts }), 'multi_choice')).toBe(true)
    expect(answerShapeChanges(f({ type: 'single_choice', options: opts }), 'dropdown')).toBe(false)
    expect(answerShapeChanges(f({ type: 'short_text' }), 'email')).toBe(false)
  })

  it('leaves the form alone for an incompatible target', () => {
    const form = spec.vectors[0].form
    expect(convertField(form, 'topics', 'email').form).toBe(form)
    expect(convertField(form, 'nope', 'single_choice').form).toBe(form)
  })
})

describe('selectionLimits', () => {
  it('keeps min at most max, following the edited limit', () => {
    expect(selectionLimits(4, 2, 'min')).toEqual({ minSelected: 4, maxSelected: 4 })
    expect(selectionLimits(4, 2, 'max')).toEqual({ minSelected: 2, maxSelected: 2 })
    expect(selectionLimits(0, 0, 'max')).toEqual({ minSelected: undefined, maxSelected: undefined })
    expect(selectionLimits(undefined, 5, 'max')).toEqual({ minSelected: undefined, maxSelected: 5 })
  })
})
