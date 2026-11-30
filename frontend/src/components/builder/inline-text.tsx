/**
 * Form text edited in place on the canvas (docs/ux/INLINE-EDIT-AND-LOGO-SCREENS.md §1), WYSIWYG.
 *
 * Idle, it is the renderer's own text inside a focusable `role="button"` ("Edit question label:
 * Full name"). A click, tap, Enter or F2 turns the very same text editable (`contenteditable`),
 * laid out exactly as the published form lays it out: the same element, fonts, sizes and
 * spacing, a text with a Dhivehi part (`dv`) as its two parts in one row (English at the left,
 * Dhivehi at the right, each in its own direction and face) or stacked for an explicit
 * alignment. Nothing moves: the caret lands where the text was clicked, in the part that was
 * clicked. While its block is selected, an empty part shows a faint "Add Dhivehi" / "Add English"
 * in its place, idle and editing alike.
 *
 * Texts that take inline markup (`rich`: labels, titles, options, headings, help) show bold and
 * italic runs as they will be published and get a floating toolbar (`FormatToolbar`): Bold,
 * Italic and, for an element's main text, its text size (`size`). Enter, or focus leaving the
 * text, commits once (one undo step, one autosave patch), Esc cancels, Shift+Enter is a line
 * break in multi-line text. Which text is being edited lives in the builder store (`editing`), so
 * other parts (a new block, Enter in an option) can open an editor.
 */
import {
  type ClipboardEvent,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'

import { InputGroup } from '@/components/ui/input-group'
import { cn } from '@/lib/utils'
import { FormLines, FormText, PairBlocks } from '@/thaana/form-text'
import { PER_LINE, textDirection, textLang, type TextDirection } from '@/schema/direction'
import { joinText, leadText } from '@/schema/texts'

import { committed } from './bilingual-typing'
import { contentTyping } from './content-typing'
import { FormatToolbar } from './format-toolbar'
import { type SizeControl, stepSize } from './text-size'
import { focusInlineText } from './inline-edit'
import { caretToEnd, hasMark, readRuns, readText, renderRuns, renderText, selectionOffsets, selectOffsets, textLength, toggleMark } from './rich-edit'
import { useBuilder, useStore } from './store'

type EditEvent = KeyboardEvent<HTMLElement>

export interface EditControls {
  /** Current text in the editor (both parts run together: empty when every part is empty). */
  draft: string
  /** End editing: commit (or cancel) and optionally put focus back on the idle text. */
  finish: (commit: boolean, refocus?: boolean) => void
}

export interface InlineTextProps {
  /** Unique key of this text in the builder (`textKey`). */
  editKey: string
  value: string
  /** The text's Dhivehi part: set (even empty) for texts that have one, so both parts show. */
  dv?: string
  /** Commits both parts (`dv` is `''` for a text without a Dhivehi part). */
  onCommit: (text: string, dv: string) => void
  /** What it edits, for the accessible name: "question label" → "Edit question label: …". */
  name: string
  /** Direction of its block, assumed while the text is empty. */
  dir?: TextDirection
  multiline?: boolean
  /** Both parts in one row (alignment `auto`) rather than stacked. */
  split?: boolean
  /** Shown after the primary part (the required "*"). */
  end?: ReactNode
  /** The idle rendering of a non-empty value (default: the text, mixed scripts marked). */
  display?: ReactNode
  /** Shown when the value is empty: a string is a muted placeholder ("Untitled question"); a
   * node is shown as is (a button's English default text). */
  empty?: ReactNode
  /** Always shown when idle instead of the text (the answer box whose placeholder this is). */
  frame?: ReactNode
  /** `box`: the editor looks like an answer box (placeholders) instead of the text. */
  variant?: 'text' | 'box'
  /** Shown (muted) when the value is empty and `active`: an optional text's prompt. */
  prompt?: string
  /** Its block (or the form / page) is selected: prompts and empty parts show. */
  active?: boolean
  /** Select the owner; with `edit`, start editing this text in the same step. */
  activate?: (edit?: string) => void
  /** Keys while editing (options: Enter adds one, Backspace removes); return true when handled. */
  onEditKey?: (e: EditEvent, controls: EditControls) => boolean
  /** Keys on the idle text (options: Alt+↑/↓ move); return true when handled. */
  onIdleKey?: (e: KeyboardEvent<HTMLElement>) => boolean
  /** Shown faintly in the empty editor. */
  placeholder?: string
  /** Layout of the idle element. */
  block?: boolean
  className?: string
  /** Alignment (and size) of the text (a width-capped block moves to its side). */
  style?: CSSProperties
  inputClassName?: string
  /** Takes inline markup (`**bold**`, `*italic*`): rendered, and Bold / Italic in the toolbar. */
  rich?: boolean
  /** The element's text size, offered in the toolbar (its main text only). */
  size?: SizeControl
}

/** A muted English run (prompts, placeholders) that reads correctly inside a dv sheet. */
export function Prompt({ children }: { children: ReactNode }) {
  return (
    <bdi lang="en" dir="ltr" className="font-sans font-normal text-muted-foreground">
      {children}
    </bdi>
  )
}

/** A faint "Add Dhivehi" in place of an empty part of a selected block's text. */
function Ghost({ children }: { children: ReactNode }) {
  return (
    <bdi data-ghost lang="en" dir="ltr" className="df-ghost">
      {children}
    </bdi>
  )
}

type Part = 'ltr' | 'rtl'

/** Where a click on the idle text landed, so the editor puts the caret there. */
let pending: { key: string; part: Part | null; x: number; y: number } | null = null

function takePending(key: string) {
  const p = pending
  pending = null
  return p && p.key === key ? p : null
}

/** Put the caret at the viewport point (x, y) when it falls inside `root`. */
function caretAtPoint(root: HTMLElement, x: number, y: number): boolean {
  const doc = root.ownerDocument as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }
  let node: Node | null = null
  let offset = 0
  const pos = doc.caretPositionFromPoint?.(x, y)
  if (pos) {
    node = pos.offsetNode
    offset = pos.offset
  } else {
    const range = doc.caretRangeFromPoint?.(x, y)
    if (range) {
      node = range.startContainer
      offset = range.startOffset
    }
  }
  if (!node || !root.contains(node)) return false
  const sel = doc.getSelection()
  if (!sel) return false
  const range = doc.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
  return true
}

export function InlineText(props: InlineTextProps) {
  const store = useStore()
  const editing = useBuilder((s) => s.editing === props.editKey)
  const locked = useBuilder((s) => s.locked)
  const { value, dv, active, block } = props
  const interactive = !store.readOnly && !locked
  const pressed = useRef(false)

  if (editing && interactive) return <InlineEditor {...props} />

  const filled = value.trim() !== '' || (dv ?? '').trim() !== ''
  if (!props.frame && !filled && props.empty === undefined && !(active && props.prompt)) return null
  const empty = props.empty ?? props.prompt
  // A selected block's text with one part empty shows the empty part faintly in its place, as
  // the editor will (no jump when editing starts).
  const ghost = active && interactive && dv !== undefined && filled && !props.frame && (!value.trim() || !dv.trim())
  const shown = props.multiline ? (
    <FormLines text={value} dv={dv} />
  ) : (
    <FormText text={value} dv={dv} split={props.split ?? true} end={props.end} />
  )
  const body = props.display ?? shown
  const content =
    props.frame ??
    (filled
      ? ghost
        ? <GhostPair {...props} body={body} />
        : body
      : typeof empty === 'string'
        ? (
            <>
              <Prompt>{empty}</Prompt>
              {props.end}
            </>
          )
        : empty)
  const Tag = block ? 'div' : 'span'
  // The text keeps its own direction inside its block (an English option in a Dhivehi question).
  const lead = leadText(value, dv)
  const own = filled && !props.frame && !props.display ? { dir: textDirection(lead), lang: textLang(lead) } : {}
  const joined = joinText(value, dv)
  if (!interactive)
    return (
      <Tag className={props.className} style={props.style} {...own}>
        {content}
      </Tag>
    )

  const start = (e: MouseEvent | KeyboardEvent) => {
    e.stopPropagation()
    // Inside a <label>: don't let the label forward the click to the (inert) answer box.
    e.preventDefault()
    if ('clientX' in e && e.detail > 0) {
      const part = (e.target as HTMLElement).closest<HTMLElement>('[data-part]')?.dataset.part
      pending = { key: props.editKey, part: part === 'rtl' || part === 'ltr' ? part : null, x: e.clientX, y: e.clientY }
    } else pending = null
    // Mount and focus the editor inside the click: phones only open the keyboard for a focus
    // that happens during the tap itself.
    flushSync(() => (props.activate ? props.activate(props.editKey) : store.setEditing(props.editKey)))
  }
  return (
    <Tag
      role="button"
      tabIndex={0}
      data-inline-text={props.editKey}
      {...own}
      style={props.style}
      aria-label={`Edit ${props.name}${joined ? `: ${joined}` : ''}`}
      className={cn(
        'relative cursor-text rounded-xs outline-offset-2 box-decoration-clone',
        // Touch: a 44px tap area around short texts, without moving anything.
        "pointer-coarse:before:absolute pointer-coarse:before:-inset-2.5 pointer-coarse:before:content-['']",
        'hover:outline-1 hover:outline-input hover:outline-dashed',
        'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        block ? 'block' : 'inline',
        props.className,
      )}
      onClick={start}
      // A press selects and edits on click. Selecting already on focus (mouse down) would show
      // the block's prompts and move the text away before the click lands.
      onPointerDown={() => {
        pressed.current = true
      }}
      onFocus={(e: FocusEvent) => {
        if (e.target === e.currentTarget && !active && !pressed.current) props.activate?.()
        pressed.current = false
      }}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        if (props.onIdleKey?.(e)) return
        if (e.key === 'Enter' || e.key === 'F2') {
          e.preventDefault()
          start(e)
        }
      }}
    >
      {content}
    </Tag>
  )
}

/** The idle text with its empty part shown faintly where it goes (`Ghost`). */
function GhostPair({ value, dv = '', multiline, split, end, body }: InlineTextProps & { body: ReactNode }) {
  const enEmpty = !value.trim()
  const row = split ?? true
  const label = enEmpty ? 'Add English' : 'Add Dhivehi'
  if (multiline)
    return enEmpty ? (
      <PairBlocks split={row} first={<Ghost>{label}</Ghost>} second={body} />
    ) : (
      <PairBlocks split={row} first={body} second={<Ghost>{label}</Ghost>} />
    )
  const lead = enEmpty ? dv : value
  return (
    <span
      dir={row ? 'ltr' : undefined}
      data-slot="bilingual"
      data-stacked={row ? undefined : ''}
      className={row ? 'flex w-full flex-wrap items-baseline gap-x-6 gap-y-1' : 'flex w-full flex-col gap-1'}
    >
      <span dir={enEmpty ? 'ltr' : textDirection(lead)} lang={enEmpty ? 'en' : textLang(lead)} data-part="ltr" className={row ? 'min-w-0 text-start' : 'block'}>
        {enEmpty ? <Ghost>{label}</Ghost> : <FormText text={value} />}
        {end}
      </span>
      <span lang="dv" dir="rtl" data-part="rtl" className={row ? 'min-w-0 me-auto text-start' : 'block'}>
        {enEmpty ? <FormText text={dv} /> : <Ghost>{label}</Ghost>}
      </span>
    </span>
  )
}

/** Mod (Ctrl or ⌘) without Alt. */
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

function InlineEditor({
  editKey,
  value,
  dv: dvValue,
  onCommit,
  name,
  dir,
  multiline,
  split,
  end,
  onEditKey,
  placeholder,
  block,
  className,
  style,
  inputClassName,
  variant,
  rich,
  size,
}: InlineTextProps) {
  const store = useStore()
  const box = variant === 'box'
  const pair = dvValue !== undefined
  const markup = !!rich && !box
  const [draft, setDraft] = useState(value)
  const [dvDraft, setDvDraft] = useState(dvValue ?? '')
  const [marks, setMarks] = useState({ b: false, i: false, part: 'ltr' as Part })
  const enRef = useRef<HTMLElement | null>(null)
  const dvRef = useRef<HTMLElement | null>(null)
  const done = useRef(false)
  const initial = useRef({ value, dv: dvValue ?? '' })
  // What a commit saves: a mixed text typed into the English part while the Dhivehi one is
  // empty moves into its two parts (`committed`).
  const latest = useRef({ draft, dvDraft, onCommit, pair })
  useEffect(() => {
    latest.current = { draft, dvDraft, onCommit, pair }
  })

  const boot = useRef({ editKey, markup, pair })
  useLayoutEffect(() => {
    const en = enRef.current
    if (!en) return
    const { editKey: key, markup: rich, pair: two } = boot.current
    const first = initial.current
    renderText(en, first.value, rich)
    if (dvRef.current) renderText(dvRef.current, first.dv, rich)
    const p = takePending(key)
    const dvFirst = p?.part === 'rtl' || (!p && two && !first.value.trim() && !!first.dv.trim())
    const target = (dvFirst && dvRef.current) || en
    target.focus({ preventScroll: true })
    if (!(p && caretAtPoint(target, p.x, p.y))) caretToEnd(target)
    target.scrollIntoView?.({ block: 'nearest' })
    // Mounted once per edit: later renders never rewrite what is being typed.
  }, [])

  const changed = (text: string, dv: string) => text !== initial.current.value || dv !== initial.current.dv

  // Unmounted without Enter or blur (another text opened, the block went away): keep the text.
  useEffect(() => {
    done.current = false
    const first = initial.current
    return () => {
      if (done.current) return
      const { draft: d, dvDraft: v, onCommit: commit, pair: two } = latest.current
      if (d !== first.value || v !== first.dv) {
        const out = committed(two, d, v)
        commit(out.text, out.dv)
      }
    }
  }, [])

  // Toolbar state follows the caret.
  useEffect(() => {
    const doc = enRef.current?.ownerDocument
    if (!doc) return
    const update = () => {
      const part = dvRef.current?.contains(doc.activeElement) ? 'rtl' : 'ltr'
      const root = part === 'rtl' ? dvRef.current : enRef.current
      if (!root) return
      const sel = selectionOffsets(root)
      if (!sel) return
      const runs = readRuns(root)
      setMarks({ b: hasMark(runs, sel[0], sel[1], 'b'), i: hasMark(runs, sel[0], sel[1], 'i'), part })
    }
    doc.addEventListener('selectionchange', update)
    return () => doc.removeEventListener('selectionchange', update)
  }, [])

  const read = (root: HTMLElement | null) => (root ? readText(root, markup, !!multiline) : '')

  const sync = () => {
    const en = enRef.current
    const dvEl = dvRef.current
    for (const root of [en, dvEl]) {
      // A part emptied by deleting keeps a stray <br> in some browsers: clear it so its
      // placeholder shows.
      if (root && root.childNodes.length > 0 && readRuns(root).length === 0) root.replaceChildren()
    }
    const next = { draft: read(en), dvDraft: pair ? read(dvEl) : '' }
    latest.current = { ...latest.current, ...next }
    setDraft(next.draft)
    setDvDraft(next.dvDraft)
    return next
  }

  const finish = (commit: boolean, refocus = false) => {
    if (done.current) return
    done.current = true
    const now = commit ? sync() : null
    if (now && changed(now.draft, now.dvDraft)) {
      const out = committed(pair, now.draft, now.dvDraft)
      onCommit(out.text, out.dv)
    }
    if (store.get().editing === editKey) store.setEditing(null)
    if (refocus) focusInlineText(editKey)
  }

  const focused = (): HTMLElement | null => {
    const doc = enRef.current?.ownerDocument
    if (dvRef.current && dvRef.current.contains(doc?.activeElement ?? null)) return dvRef.current
    return enRef.current
  }

  const mark = (m: 'b' | 'i') => {
    const root = focused()
    if (!root || !markup) return
    // Thaana has no italic (no slanted face, never a synthetic one).
    if (m === 'i' && root === dvRef.current) return
    const len = textLength(root)
    const sel = selectionOffsets(root) ?? [len, len]
    const [s, e] = sel[0] === sel[1] ? [0, len] : sel
    const runs = toggleMark(readRuns(root), s, e, m)
    renderRuns(root, runs)
    selectOffsets(root, sel[0], sel[1])
    setMarks((x) => ({ ...x, [m]: hasMark(runs, s, e, m) }))
    sync()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (onEditKey?.(e, { draft: latest.current.draft + latest.current.dvDraft, finish })) return
    const k = e.key.toLowerCase()
    if (mod(e) && !e.shiftKey && (k === 'b' || k === 'i')) {
      e.preventDefault()
      mark(k)
    } else if (mod(e) && !e.shiftKey && k === 'u') {
      e.preventDefault()
    } else if (mod(e) && e.shiftKey && size && (e.key === '>' || e.key === '.' || e.key === '<' || e.key === ',')) {
      e.preventDefault()
      size.onChange(stepSize(size, e.key === '>' || e.key === '.' ? 1 : -1))
    } else if (e.key === 'Escape') {
      e.preventDefault()
      finish(false, true)
    } else if (e.key === 'Enter' && !(multiline && e.shiftKey)) {
      e.preventDefault()
      finish(true, true)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const root = e.currentTarget
      const doc = root.ownerDocument
      if (!(typeof doc.execCommand === 'function' && doc.execCommand('insertLineBreak'))) insertPlain(root, '\n')
      sync()
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLElement>) => {
    // Pasted text only, never markup from elsewhere.
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    insertPlain(e.currentTarget, multiline ? text : text.replace(/\s*[\r\n]+\s*/g, ' '))
    sync()
  }

  const enTyping = contentTyping(draft, pair ? 'ltr' : dir)
  const dvTyping = dvDraft.trim() ? contentTyping(dvDraft, 'rtl') : ({ dir: 'rtl', lang: 'dv' } as const)
  const editable = (part: Part) => {
    const isDv = part === 'rtl'
    const typing = isDv ? dvTyping : enTyping
    const Tag = multiline ? 'div' : 'span'
    const empty = isDv ? !dvDraft.trim() : !draft.trim()
    return (
      <Tag
        ref={(node: HTMLElement | null) => {
          ;(isDv ? dvRef : enRef).current = node
        }}
        contentEditable
        suppressContentEditableWarning
        tabIndex={0}
        role="textbox"
        aria-multiline={multiline || undefined}
        aria-label={pair ? `Edit ${name}, ${isDv ? 'Dhivehi' : 'English'}` : `Edit ${name}`}
        data-rich-editor
        data-placeholder={isDv ? 'Add Dhivehi' : pair ? (placeholder ?? 'Add English') : placeholder}
        dir={typing.dir}
        lang={empty && isDv ? 'dv' : typing.lang}
        autoCapitalize="sentences"
        enterKeyHint={multiline ? 'enter' : 'done'}
        spellCheck
        className={cn(
          'df-editor min-w-[1ch] cursor-text whitespace-pre-wrap outline-none',
          multiline ? cn('block', PER_LINE) : 'inline',
          inputClassName,
        )}
        onInput={sync}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onDrop={(e) => e.preventDefault()}
        onClick={(e) => e.stopPropagation()}
      />
    )
  }

  const row = split ?? true
  let body: ReactNode
  if (!pair) body = <>{editable('ltr')}{end}</>
  else if (box)
    body = (
      <>
        {editable('ltr')}
        <span aria-hidden className="text-muted-foreground"> / </span>
        {editable('rtl')}
      </>
    )
  else if (multiline)
    body = (
      <PairBlocks
        split={row}
        first={editable('ltr')}
        second={editable('rtl')}
      />
    )
  else
    body = (
      <span
        dir={row ? 'ltr' : undefined}
        data-slot="bilingual"
        data-stacked={row ? undefined : ''}
        className={row ? 'flex w-full flex-wrap items-baseline gap-x-6 gap-y-1' : 'flex w-full flex-col gap-1'}
      >
        <span dir={enTyping.dir} lang={draft.trim() ? enTyping.lang : 'en'} data-part="ltr" className={row ? 'min-w-0 text-start' : 'block'}>
          {editable('ltr')}
          {end}
        </span>
        <span lang="dv" dir="rtl" data-part="rtl" className={row ? 'min-w-0 me-auto text-start' : 'block'}>
          {editable('rtl')}
        </span>
      </span>
    )

  const Wrap = block || box || multiline ? 'div' : 'span'
  const lead = leadText(draft, dvDraft)
  const own = lead.trim() ? { dir: textDirection(lead), lang: textLang(lead) } : {}
  const wrapper = (
    <Wrap
      data-inline-editor={editKey}
      {...(box ? {} : own)}
      style={box ? undefined : style}
      className={cn(box ? 'block w-full' : block ? 'block' : 'inline', !box && className)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) finish(true)
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {box ? (
        // A placeholder is typed where it shows: inside a box like the answer box.
        <InputGroup className={cn('df-control h-auto items-baseline px-3 py-2 text-base text-muted-foreground', multiline && 'min-h-28 items-start')}>
          <div className={cn('min-w-0 flex-1', multiline && PER_LINE)} dir={pair ? 'ltr' : dir}>
            {body}
          </div>
        </InputGroup>
      ) : (
        body
      )}
    </Wrap>
  )
  return (
    <FormatToolbar
      open
      bold={marks.b}
      italic={marks.i}
      onMark={markup ? mark : undefined}
      italicDisabled={marks.part === 'rtl'}
      size={size}
    >
      {wrapper}
    </FormatToolbar>
  )
}
