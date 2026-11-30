// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import { RendererContext, type RendererContextValue } from '@/renderer/context'
import type { Form } from '@/schema'

import { OptionList } from './canvas-text'
import { setElementText, textKey } from './inline-edit'
import { InlineText } from './inline-text'
import { BuilderContext, BuilderStore } from './store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeForm = (label = 'Full name'): Form => ({
  schemaVersion: '3',
  settings: { title: 'Registration' },
  pages: [
    {
      id: 'page_1',
      elements: [
        { kind: 'field', id: 'full_name', type: 'short_text', label },
        {
          kind: 'field',
          id: 'colour',
          type: 'single_choice',
          label: 'Colour',
          options: [
            { value: 'red', label: 'Red' },
            { value: 'green', label: 'Green' },
          ],
        },
      ],
    },
  ],
})

let root: Root
let host: HTMLDivElement
let store: BuilderStore

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  store?.dispose()
  vi.useRealTimers()
})

function ctx(form: Form): RendererContextValue {
  return {
    form,
    dir: 'ltr',
    mode: 'canvas',
    getValue: () => undefined,
    setValue: () => {},
    blur: () => {},
    errorFor: () => null,
    isVisible: () => true,
    isRequired: () => false,
    highlighted: new Set(),
    uploader: () => Promise.reject(new Error('test')),
    setUploading: () => {},
    rowCount: () => 1,
    addRow: () => {},
    removeRow: () => {},
  }
}

function Label({ rich }: { rich?: boolean }) {
  const form = store.get().schema
  const el = form.pages[0].elements![0]
  if (el.kind !== 'field') return null
  return (
    <InlineText
      editKey={textKey.element('full_name', 'label')}
      rich={rich}
      value={el.label}
      name="question label"
      empty="Untitled question"
      onCommit={(t) => store.edit((f) => setElementText(f, 'full_name', 'label', t).form)}
    />
  )
}

function Choices() {
  const form = store.get().schema
  const el = form.pages[0].elements![1]
  if (el.kind !== 'field' || el.type !== 'single_choice') return null
  return (
    <RendererContext.Provider value={ctx(form)}>
      <OptionList field={el} active />
    </RendererContext.Provider>
  )
}

function mount(node: () => React.ReactNode, form = makeForm()) {
  store = new BuilderStore('form-1', { schema: form, revision: 1, canUndo: false, canRedo: false })
  const render = () =>
    root.render(
      <BuilderContext.Provider value={store}>
        <TooltipProvider>{node()}</TooltipProvider>
      </BuilderContext.Provider>,
    )
  store.subscribe(() => act(render))
  act(render)
}

/** The (first) part being edited: the text itself, editable in place. */
const input = () => host.querySelector<HTMLElement>('[data-rich-editor]')!
const idle = (key: string) => host.querySelector<HTMLElement>(`[data-inline-text="${key}"]`)!

function type(el: HTMLElement, value: string) {
  act(() => {
    el.textContent = value
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function key(el: HTMLElement, k: string, init: KeyboardEventInit = {}) {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
  })
}

const label = () => {
  const el = store.get().schema.pages[0].elements![0]
  return el.kind === 'field' ? el.label : ''
}
const options = () => {
  const el = store.get().schema.pages[0].elements![1]
  return el.kind === 'field' && el.type === 'single_choice' ? el.options.map((o) => o.label) : []
}

describe('InlineText', () => {
  it('names the text it edits and starts editing on click', () => {
    mount(() => <Label />)
    const text = idle(textKey.element('full_name', 'label'))
    expect(text.getAttribute('role')).toBe('button')
    expect(text.getAttribute('aria-label')).toBe('Edit question label: Full name')
    act(() => text.click())
    expect(input().textContent).toBe('Full name')
    expect(input().getAttribute('aria-label')).toBe('Edit question label')
    expect(input().getAttribute('contenteditable')).toBe('true')
    expect(document.activeElement).toBe(input())
  })

  it('commits once on Enter: one undo step, nothing saved per keystroke', () => {
    mount(() => <Label />)
    act(() => idle(textKey.element('full_name', 'label')).click())
    type(input(), 'Full nam')
    type(input(), 'Full name as on ID')
    expect(label()).toBe('Full name')
    key(input(), 'Enter')
    expect(label()).toBe('Full name as on ID')
    expect(store.get().undoStack).toHaveLength(1)
    expect(store.get().editing).toBeNull()
    act(() => void store.undo())
    expect(label()).toBe('Full name')
  })

  it('cancels on Escape', () => {
    mount(() => <Label />)
    act(() => idle(textKey.element('full_name', 'label')).click())
    type(input(), 'Something else')
    key(input(), 'Escape')
    expect(label()).toBe('Full name')
    expect(store.get().undoStack).toHaveLength(0)
    expect(host.querySelector('[data-rich-editor]')).toBeNull()
  })

  it('commits on blur and ignores an unchanged commit', () => {
    mount(() => <Label />)
    act(() => idle(textKey.element('full_name', 'label')).click())
    act(() => input().dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(store.get().undoStack).toHaveLength(0)
    act(() => idle(textKey.element('full_name', 'label')).click())
    type(input(), 'Name')
    act(() => input().dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(label()).toBe('Name')
  })

  it('starts editing with Enter on the focused text', () => {
    mount(() => <Label />)
    key(idle(textKey.element('full_name', 'label')), 'Enter')
    expect(input().textContent).toBe('Full name')
  })

  it('shows bold and italic as they publish, and Ctrl+B bolds the selection', () => {
    mount(() => <Label rich />, makeForm('Your *full* name'))
    expect(idle(textKey.element('full_name', 'label')).querySelector('em')?.textContent).toBe('full')
    act(() => idle(textKey.element('full_name', 'label')).click())
    expect(input().querySelector('em')?.textContent).toBe('full')
    act(() => document.getSelection()!.selectAllChildren(input()))
    key(input(), 'b', { ctrlKey: true })
    expect(input().querySelector('strong')?.textContent).toBe('Your full name')
    key(input(), 'Enter')
    expect(label()).toBe('**Your full name**')
  })

  it('keeps markup out of plain texts', () => {
    mount(() => <Label />)
    act(() => idle(textKey.element('full_name', 'label')).click())
    key(input(), 'b', { ctrlKey: true })
    expect(input().querySelector('strong')).toBeNull()
    key(input(), 'Enter')
    expect(label()).toBe('Full name')
  })

  it('edits a Dhivehi label right to left, with no keyboard toggle', () => {
    mount(() => <Label />, makeForm('ފުރިހަމަ ނަން'))
    act(() => idle(textKey.element('full_name', 'label')).click())
    expect(input().getAttribute('dir')).toBe('rtl')
    expect(input().getAttribute('lang')).toBe('dv')
    expect(host.querySelector('[aria-label="Thaana keyboard"]')).toBeNull()
  })

  it('edits an English label left to right in a bilingual form', () => {
    mount(() => <Label />, makeForm('Name / ނަން'))
    act(() => idle(textKey.element('full_name', 'label')).click())
    expect(input().getAttribute('dir')).toBe('ltr')
    expect(input().getAttribute('lang')).toBe('en')
    key(input(), 'Escape')
  })

  it('switches direction as the text changes script', () => {
    mount(() => <Label />)
    act(() => idle(textKey.element('full_name', 'label')).click())
    type(input(), 'ނަން / Name')
    expect(input().getAttribute('dir')).toBe('rtl')
    expect(input().getAttribute('lang')).toBe('dv')
    key(input(), 'Escape')
  })
})

describe('OptionList', () => {
  it('Enter adds the next option below, typed and committed as one change', () => {
    mount(() => <Choices />)
    act(() => idle(textKey.option('colour', 'red')).click())
    key(input(), 'Enter')
    expect(store.get().editing).toBe(textKey.newOption('colour', 0))
    type(input(), 'Blue')
    key(input(), 'Enter')
    expect(options()).toEqual(['Red', 'Blue', 'Green'])
    // The next new option is open; leaving it empty adds nothing.
    expect(store.get().editing).toBe(textKey.newOption('colour', 1))
    key(input(), 'Enter')
    expect(options()).toEqual(['Red', 'Blue', 'Green'])
  })

  it('Backspace in an empty option removes it and edits the one above', () => {
    mount(() => <Choices />)
    act(() => idle(textKey.option('colour', 'green')).click())
    type(input(), '')
    key(input(), 'Backspace')
    expect(options()).toEqual(['Red'])
    expect(store.get().editing).toBe(textKey.option('colour', 'red'))
  })

  it('Alt+ArrowUp moves an option', () => {
    mount(() => <Choices />)
    key(idle(textKey.option('colour', 'green')), 'ArrowUp', { altKey: true })
    expect(options()).toEqual(['Green', 'Red'])
  })

  it('adds and removes "Other"', () => {
    mount(() => <Choices />)
    const add = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Other'))!
    act(() => add.click())
    const el = store.get().schema.pages[0].elements![1]
    expect(el.kind === 'field' && el.type === 'single_choice' && el.allowOther).toBe(true)
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Remove “Other”"]')!.click())
    const after = store.get().schema.pages[0].elements![1]
    expect(after).not.toHaveProperty('allowOther')
  })
})
