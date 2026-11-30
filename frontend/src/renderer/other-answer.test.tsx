// @vitest-environment happy-dom
// Restored answers (saved progress) that are not text must never break the "Other" choice.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Form } from '@/schema'

import type { Uploader } from './context'

import { FormRenderer } from './form-view'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const options = [
  { value: 'red', label: 'Red' },
  { value: 'blue', label: 'Blue' },
]
const form = {
  schemaVersion: '3',
  settings: { title: 'Colours' },
  pages: [
    {
      id: 'page_1',
      elements: [
        { kind: 'field', id: 'many', type: 'multi_choice', label: 'Many', options, allowOther: true },
        { kind: 'field', id: 'one', type: 'single_choice', label: 'One', options, allowOther: true },
        { kind: 'field', id: 'note', type: 'short_text', label: 'Note' },
      ],
    },
  ],
} as unknown as Form

const uploader: Uploader = async (file) => ({ fileId: 'f', name: file.name, size: file.size, mime: file.type })

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

async function show(initialAnswers: Record<string, unknown>) {
  await act(async () => {
    root.render(
      <FormRenderer
        form={form}
        mode="preview"
        uploader={uploader}
        initialAnswers={initialAnswers}
        onSubmit={async () => ({ ok: true, reference: 'x' })}
      />,
    )
  })
  // The multiple-choice control and the "Other" box are lazy chunks.
  await vi.waitFor(() => expect(host.querySelector('#q-many-other')).not.toBeNull())
}

const otherBox = (id: string) => host.querySelector<HTMLInputElement>(`#q-${id}-other-text`)
const checked = (id: string) => host.querySelector(`#${id}`)?.getAttribute('aria-checked') === 'true'

describe('the "Other" choice with restored answers', () => {
  it.each([
    ['a number', [5]],
    ['an object', [{ text: 'teal' }]],
    ['a nested list', [['teal']]],
    ['null', [null]],
  ])('ignores %s in a multiple-choice answer', async (_, odd) => {
    await show({ many: ['red', ...odd], one: odd[0] })
    expect(host.querySelector('#q-note')).not.toBeNull()
    expect(checked('q-many')).toBe(true)
    expect(checked('q-many-other')).toBe(false)
    expect(otherBox('many')).toBeNull()
    expect(otherBox('one')).toBeNull()
  })

  it('ignores a list in a single-choice answer', async () => {
    await show({ one: ['teal'] })
    expect(host.querySelector('#q-note')).not.toBeNull()
    expect(otherBox('one')).toBeNull()
  })

  it('still opens the box with typed text', async () => {
    await show({ many: ['blue', 'ރަތް ކުލަ'] })
    await vi.waitFor(() => expect(otherBox('many')).not.toBeNull())
    expect(otherBox('many')!.value).toBe('ރަތް ކުލަ')
    expect(otherBox('many')!.dir).toBe('rtl')
  })
})
