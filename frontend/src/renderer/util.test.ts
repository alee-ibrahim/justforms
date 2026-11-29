import { describe, expect, it } from 'vitest'

import { evaluate } from '@/logic/engine'
import { buildIndex } from '@/logic/form-index'
import type { Form } from '@/schema'

import { selectionText } from './selection-text'
import { padToMinRows } from './util'

const form = {
  schemaVersion: '2',
  settings: { title: 'Board' },
  pages: [
    {
      id: 'page_1',
      elements: [
        {
          kind: 'repeater',
          id: 'members',
          label: 'Members',
          minRows: 2,
          elements: [{ kind: 'field', id: 'member_name', type: 'short_text', label: 'Name', required: true }],
        },
        { kind: 'repeater', id: 'extras', label: 'Extras', elements: [{ kind: 'field', id: 'extra', type: 'short_text', label: 'Extra' }] },
      ],
    },
  ],
} as unknown as Form

describe('padToMinRows', () => {
  const elements = () => buildIndex(form).elements.values()

  it('adds the empty rows the renderer shows, so their required questions count', () => {
    const padded = padToMinRows(elements(), {})
    expect(padded).toEqual({ members: [{}, {}] })
    const ev = evaluate(form, padded)
    expect(ev.rows.members.map((r) => r.required)).toEqual([['member_name'], ['member_name']])
    // Without padding there are no rows to check (the bug: Next went on).
    expect(evaluate(form, {}).rows.members ?? []).toEqual([])
  })

  it('keeps answers that already have enough rows, and fills up short ones', () => {
    const full = { members: [{ member_name: 'A' }, {}, {}] }
    expect(padToMinRows(elements(), full)).toBe(full)
    expect(padToMinRows(elements(), { members: [{ member_name: 'A' }] })).toEqual({
      members: [{ member_name: 'A' }, {}],
    })
  })
})

describe('selectionText', () => {
  it('words the multiple-choice limit', () => {
    expect(selectionText(undefined, 5)).toBe('Select up to 5')
    expect(selectionText(1, 5)).toBe('Select up to 5')
    expect(selectionText(2, 5)).toBe('Select 2 to 5')
    expect(selectionText(3, 3)).toBe('Select 3')
    expect(selectionText(2, undefined)).toBe('Select at least 2')
    expect(selectionText(1, undefined)).toBeNull()
    expect(selectionText(undefined, undefined)).toBeNull()
  })
})
