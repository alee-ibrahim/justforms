/**
 * A box in the inspector that edits a form text with its inline markup shown formatted (bold
 * and italic as they publish, never raw `**`), with the canvas's floating toolbar (Bold,
 * Italic). Same reading and writing as the canvas editors (`rich-edit.ts`); a shadcn InputGroup
 * frames it like the other boxes. Each keystroke reports the text (as markup) to `onChange`,
 * like a textarea; a new `value` from elsewhere (undo, the canvas) is shown while the box is
 * not focused.
 */
import { type ClipboardEvent, type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { InputGroup } from '@/components/ui/input-group'
import { cn } from '@/lib/utils'
import { PER_LINE, type TextDirection } from '@/schema/direction'

import { contentTyping } from './content-typing'
import { FormatToolbar } from './format-toolbar'
import { hasMark, readRuns, readText, renderRuns, renderText, selectionOffsets, selectOffsets, textLength, toggleMark } from './rich-edit'

const mod = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.altKey

function insertPlain(root: HTMLElement, text: string) {
  const doc = root.ownerDocument
  if (typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, text)) return
  const sel = doc.getSelection()
  if (!sel || sel.rangeCount === 0) return
  const range = sel.getRangeAt(0)
  range.deleteContents()
  const node = doc.createTextNode(text)
  range.insertNode(node)
  range.setStartAfter(node)
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
}

export function RichBox({
  id,
  value,
  onChange,
  hint,
  dv,
  multiline,
  label,
  placeholder,
  invalid,
  end,
  className,
}: {
  id?: string
  value: string
  onChange: (text: string) => void
  /** Direction while empty. */
  hint: TextDirection
  /** A Dhivehi part: right to left, Thaana face. */
  dv?: boolean
  multiline?: boolean
  label: string
  placeholder?: string
  invalid?: boolean
  /** An addon after the text (the EN / DV tag). */
  end?: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState(false)
  const [marks, setMarks] = useState({ b: false, i: false })

  // Show a value that changed elsewhere; never rewrite what is being typed.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || el.ownerDocument.activeElement === el) return
    if (readText(el, true, !!multiline) !== value) renderText(el, value, true)
  }, [value, multiline])

  useEffect(() => {
    if (!focused) return
    const el = ref.current
    if (!el) return
    const doc = el.ownerDocument
    const update = () => {
      const sel = selectionOffsets(el)
      if (!sel) return
      const runs = readRuns(el)
      setMarks({ b: hasMark(runs, sel[0], sel[1], 'b'), i: hasMark(runs, sel[0], sel[1], 'i') })
    }
    doc.addEventListener('selectionchange', update)
    return () => doc.removeEventListener('selectionchange', update)
  }, [focused])

  const report = () => {
    const el = ref.current
    if (!el) return
    if (el.childNodes.length > 0 && readRuns(el).length === 0) el.replaceChildren()
    onChange(readText(el, true, !!multiline))
  }

  const mark = (m: 'b' | 'i') => {
    const el = ref.current
    // Thaana has no italic (no slanted face, never a synthetic one).
    if (!el || (m === 'i' && dv)) return
    const len = textLength(el)
    const sel = selectionOffsets(el) ?? [len, len]
    const [s, e] = sel[0] === sel[1] ? [0, len] : sel
    const runs = toggleMark(readRuns(el), s, e, m)
    renderRuns(el, runs)
    selectOffsets(el, sel[0], sel[1])
    setMarks((x) => ({ ...x, [m]: hasMark(runs, s, e, m) }))
    report()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return
    const k = e.key.toLowerCase()
    if (mod(e) && !e.shiftKey && (k === 'b' || k === 'i')) {
      e.preventDefault()
      mark(k)
    } else if (mod(e) && !e.shiftKey && k === 'u') e.preventDefault()
    else if (e.key === 'Enter') {
      e.preventDefault()
      if (!multiline) return
      const doc = e.currentTarget.ownerDocument
      if (!(typeof doc.execCommand === 'function' && doc.execCommand('insertLineBreak'))) insertPlain(e.currentTarget, '\n')
      report()
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    insertPlain(e.currentTarget, multiline ? text : text.replace(/\s*[\r\n]+\s*/g, ' '))
    report()
  }

  const typing = value.trim() ? contentTyping(value, hint) : dv ? ({ dir: 'rtl', lang: 'dv' } as const) : contentTyping('', hint)
  return (
    <FormatToolbar open={focused} bold={marks.b} italic={marks.i} onMark={mark} italicDisabled={dv}>
      <InputGroup className={cn('h-auto items-start', className)}>
        <div
          ref={ref}
          id={id}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          tabIndex={0}
          aria-label={label}
          aria-multiline={multiline || undefined}
          aria-invalid={invalid || undefined}
          data-slot="input-group-control"
          data-rich-editor
          data-placeholder={placeholder}
          dir={typing.dir}
          lang={typing.lang}
          spellCheck
          className={cn(
            'df-box min-w-0 flex-1 cursor-text px-3 py-1.5 text-base whitespace-pre-wrap outline-none',
            multiline ? cn('min-h-14', PER_LINE) : 'min-h-9',
          )}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onInput={report}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onDrop={(e) => e.preventDefault()}
        />
        {end}
      </InputGroup>
    </FormatToolbar>
  )
}
