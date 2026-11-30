/**
 * Form text edited in place on the canvas (docs/ux/INLINE-EDIT-AND-LOGO-SCREENS.md §1).
 *
 * Idle, it is the renderer's own text inside a focusable `role="button"` ("Edit question label:
 * Full name"). A click, tap, Enter or F2 swaps in official shadcn input groups set in the text's
 * own typography: one box for a plain text, or two for a text with a Dhivehi part (`dv`): an
 * English box (left to right) and a Dhivehi box (right to left, Thaana face and size). Every box
 * is a textarea that grows with its text (`field-sizing: content`), so long titles and labels wrap
 * instead of scrolling sideways. Enter, or focus leaving the boxes, commits once (one undo step,
 * one autosave patch), Esc cancels, Shift+Enter is a line break in multi-line text. Which text is
 * being edited lives in the builder store (`editing`), so other parts (a new block, Enter in an
 * option) can open an editor.
 */
import {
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

import { InputGroup, InputGroupTextarea } from '@/components/ui/input-group'
import { cn } from '@/lib/utils'
import { FormLines, FormText } from '@/thaana/form-text'
import { PER_LINE, textDirection, textLang, type TextDirection } from '@/schema/direction'
import { joinText, leadText } from '@/schema/texts'

import { committed, oneLine } from './bilingual-typing'
import { contentTyping } from './content-typing'
import { focusInlineText } from './inline-edit'
import { useBuilder, useStore } from './store'

type EditEvent = KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>

export interface EditControls {
  /** Current text in the boxes (both parts run together: empty when every box is empty). */
  draft: string
  /** End editing: commit (or cancel) and optionally put focus back on the idle text. */
  finish: (commit: boolean, refocus?: boolean) => void
}

export interface InlineTextProps {
  /** Unique key of this text in the builder (`textKey`). */
  editKey: string
  value: string
  /** The text's Dhivehi part: set (even empty) for texts that have one, so two boxes show. */
  dv?: string
  /** Commits both parts (`dv` is `''` for a text without a Dhivehi part). */
  onCommit: (text: string, dv: string) => void
  /** What it edits, for the accessible name: "question label" → "Edit question label: …". */
  name: string
  /** Direction of its block, assumed while the box is empty. */
  dir?: TextDirection
  multiline?: boolean
  /** Idle, both parts in one row (alignment `auto`) rather than stacked. */
  split?: boolean
  /** Shown after the primary part when idle (the required "*"). */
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
  /** Its block (or the form / page) is selected: prompts show. */
  active?: boolean
  /** Select the owner; with `edit`, start editing this text in the same step. */
  activate?: (edit?: string) => void
  /** Keys while editing (options: Enter adds one, Backspace removes); return true when handled. */
  onEditKey?: (e: EditEvent, controls: EditControls) => boolean
  /** Keys on the idle text (options: Alt+↑/↓ move); return true when handled. */
  onIdleKey?: (e: KeyboardEvent<HTMLElement>) => boolean
  /** Placeholder inside the box while editing. */
  placeholder?: string
  /** Layout of the idle element. */
  block?: boolean
  className?: string
  /** Alignment of the idle text (a width-capped block moves to its side). */
  style?: CSSProperties
  inputClassName?: string
}

/** A muted English run (prompts, placeholders) that reads correctly inside a dv sheet. */
export function Prompt({ children }: { children: ReactNode }) {
  return (
    <bdi lang="en" dir="ltr" className="font-sans font-normal text-muted-foreground">
      {children}
    </bdi>
  )
}

export function InlineText(props: InlineTextProps) {
  const store = useStore()
  const editing = useBuilder((s) => s.editing === props.editKey)
  const locked = useBuilder((s) => s.locked)
  const { value, dv = '', active, block } = props
  const interactive = !store.readOnly && !locked
  const pressed = useRef(false)

  if (editing && interactive) return <InlineEditor {...props} />

  const filled = value.trim() !== '' || dv.trim() !== ''
  if (!props.frame && !filled && props.empty === undefined && !(active && props.prompt)) return null
  const empty = props.empty ?? props.prompt
  const shown = props.multiline ? (
    <FormLines text={value} dv={dv} />
  ) : (
    <FormText text={value} dv={dv} split={props.split ?? true} end={props.end} />
  )
  const content =
    props.frame ??
    (filled
      ? (props.display ?? shown)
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
    // Mount and focus the input inside the click: phones only open the keyboard for a focus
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

/** Typography of the text it replaces; a quiet box shows what is being typed into. */
const TEXT =
  'h-auto min-h-0 pointer-coarse:min-h-11 rounded-sm bg-transparent px-1.5 py-0.5 shadow-none text-[length:inherit] md:text-[length:inherit] font-[inherit] leading-[inherit] tracking-[inherit] dark:bg-transparent'

function InlineEditor({
  editKey,
  value,
  dv: dvValue,
  onCommit,
  name,
  dir,
  multiline,
  onEditKey,
  placeholder,
  block,
  inputClassName,
  variant,
}: InlineTextProps) {
  const store = useStore()
  const box = variant === 'box'
  const pair = dvValue !== undefined
  const [draft, setDraft] = useState(value)
  const [dvDraft, setDvDraft] = useState(dvValue ?? '')
  const ref = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)
  const initial = useRef({ value, dv: dvValue ?? '' })
  // What a commit saves: a mixed text typed into the English box while the Dhivehi one is empty
  // moves into its two parts (`committed`).
  const latest = useRef({ draft, dvDraft, onCommit, pair })
  useEffect(() => {
    latest.current = { draft, dvDraft, onCommit, pair }
  })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus({ preventScroll: true })
    const end = el.value.length
    el.setSelectionRange(end, end)
    el.scrollIntoView?.({ block: 'nearest' })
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

  const finish = (commit: boolean, refocus = false) => {
    if (done.current) return
    done.current = true
    if (commit && changed(draft, dvDraft)) {
      const out = committed(pair, draft, dvDraft)
      onCommit(out.text, out.dv)
    }
    if (store.get().editing === editKey) store.setEditing(null)
    if (refocus) focusInlineText(editKey)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (onEditKey?.(e, { draft: draft + dvDraft, finish })) return
    if (e.key === 'Escape') {
      e.preventDefault()
      finish(false, true)
    } else if (e.key === 'Enter' && !(multiline && e.shiftKey)) {
      e.preventDefault()
      finish(true, true)
    }
  }

  const clean = (text: string) => (multiline ? text : oneLine(text))
  const common = {
    onKeyDown,
    onClick: (e: MouseEvent) => e.stopPropagation(),
    autoCapitalize: 'sentences',
    enterKeyHint: multiline ? ('enter' as const) : ('done' as const),
  }
  const Wrap = block ? 'div' : 'span'
  // Placeholders are typed in a box like the answer box; other texts in their own typography.
  const BOX = box ? 'min-h-12 sm:min-h-11 py-2.5 text-base md:text-base' : TEXT
  const group = cn(box ? 'h-auto' : '-mx-1.5 -my-0.5 h-auto w-[calc(100%+0.75rem)] rounded-sm', box && 'w-full')
  const area = cn(BOX, 'mx-0 my-0 resize-none', multiline && PER_LINE, multiline && box && 'min-h-28', inputClassName)
  return (
    <Wrap
      className={cn(block ? 'flex w-full min-w-0 flex-col gap-1.5' : 'inline-flex w-full flex-col gap-1.5 align-top')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) finish(true)
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <InputGroup className={group}>
        <InputGroupTextarea
          {...common}
          {...contentTyping(draft, pair ? 'ltr' : dir)}
          ref={ref}
          rows={multiline && box ? 3 : 1}
          value={draft}
          placeholder={placeholder}
          aria-label={pair ? `Edit ${name}, English` : `Edit ${name}`}
          className={area}
          onChange={(e) => setDraft(clean(e.target.value))}
        />
      </InputGroup>
      {pair && (
        <InputGroup className={group}>
          <InputGroupTextarea
            {...common}
            dir={dvDraft.trim() ? contentTyping(dvDraft, 'rtl').dir : 'rtl'}
            lang="dv"
            rows={multiline && box ? 3 : 1}
            value={dvDraft}
            placeholder="Dhivehi"
            aria-label={`Edit ${name}, Dhivehi`}
            className={cn(area, 'placeholder:font-sans')}
            onChange={(e) => setDvDraft(clean(e.target.value))}
          />
        </InputGroup>
      )}
    </Wrap>
  )
}
