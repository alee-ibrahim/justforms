import { describe, expect, it } from 'vitest'

import type { Element, Form } from '@/schema'

import { alignOverrides, applyAlignToAll, overridesText } from './align-all'

const field = (id: string, extra: object = {}): Element =>
  ({ kind: 'field', id, type: 'short_text', label: id, ...extra }) as Element

const form: Form = {
  schemaVersion: '3',
  settings: { title: 'T', align: 'center', titleAlign: 'right' },
  pages: [
    {
      id: 'page_1',
      align: 'left',
      elements: [
        field('a', { align: 'right' }),
        field('b'),
        { kind: 'content', contentType: 'paragraph', id: 'c1', text: 'Hi', align: 'justify' } as Element,
        {
          kind: 'section',
          id: 's1',
          align: 'center',
          elements: [field('c', { align: 'left' }), { kind: 'repeater', id: 'r1', label: 'R', elements: [field('d', { align: 'auto' })] }],
        },
      ],
    },
    { id: 'page_2', elements: [field('e', { align: null })] },
  ],
}

const hasAnyAlign = (f: Form) => JSON.stringify(f.pages).includes('"align"')

describe('form-wide alignment', () => {
  it('counts overrides by kind, nested ones included, ignoring null', () => {
    expect(alignOverrides(form)).toEqual({ questions: 3, blocks: 1, sections: 1, repeaters: 0, pages: 1, total: 6 })
    expect(overridesText(alignOverrides(form))).toBe('3 questions, 1 text block, 1 section and 1 page')
  })

  it('describes one or two kinds', () => {
    const one = { questions: 1, blocks: 0, sections: 0, repeaters: 0, pages: 0, total: 1 }
    expect(overridesText(one)).toBe('1 question')
    expect(overridesText({ ...one, pages: 2, total: 3 })).toBe('1 question and 2 pages')
    expect(overridesText({ ...one, questions: 0, total: 0 })).toBe('')
  })

  it('sets the default, clears every override and keeps the title alignment', () => {
    const next = applyAlignToAll(form, 'right')
    expect(next.settings.align).toBe('right')
    expect(next.settings.titleAlign).toBe('right')
    expect(hasAnyAlign(next)).toBe(false)
    expect(alignOverrides(next).total).toBe(0)
    // everything else is kept, and the input is not mutated
    expect(next.pages[0].elements?.map((e) => e.id)).toEqual(['a', 'b', 'c1', 's1'])
    expect(next.pages[1].elements?.[0].id).toBe('e')
    expect(alignOverrides(form).total).toBe(6)
  })

  it('stores auto as an unset default', () => {
    const next = applyAlignToAll(form, 'auto')
    expect('align' in next.settings).toBe(false)
    expect(hasAnyAlign(next)).toBe(false)
  })

  it('returns the same form when nothing changes (no undo step)', () => {
    const clean = applyAlignToAll(form, 'center')
    expect(applyAlignToAll(clean, 'center')).toBe(clean)
    expect(applyAlignToAll(clean, 'left')).not.toBe(clean)
  })
})
