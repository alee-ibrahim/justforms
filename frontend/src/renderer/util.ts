/** Pure helpers shared by the renderer components. */
import type { CSSProperties } from 'react'

import type { Element, FieldElement, Form } from '@/schema'
import { resolveAlign, textDirection, textLang, type TextAlign, type TextDirection } from '@/schema/direction'

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function widthClass(el: Element): string {
  return el.kind === 'field' && el.width === 'half' ? '@min-[32rem]:col-span-1' : '@min-[32rem]:col-span-2'
}

export type TextSize = 'sm' | 'md' | 'lg' | 'xl'

/**
 * The size of an element's main text (label, title, heading or paragraph text): its own
 * `textSize`, else the form default (`settings.textSize`), as `data-df-size` on the text. The
 * `df-text-*` classes scale by it (index.css: sm x0.875, lg x1.25, xl x1.5; DESIGN.md §16.6).
 */
export function sizeOf(el: { textSize?: TextSize | null }, form: Pick<Form, 'settings'>): { 'data-df-size'?: TextSize } {
  const size = el.textSize ?? form.settings.textSize
  return size && size !== 'md' ? { 'data-df-size': size } : {}
}

export type FormSize = 'sm' | 'md' | 'lg'

/**
 * The size of the whole form (`settings.size`) as `data-df-form` on the themed form root:
 * index.css turns it into one multiplier (--df-scale) for text, controls and spacing.
 * Medium (unset) needs no attribute. `own` is the respondent's choice, which wins.
 */
export function formSizeOf(form: Pick<Form, 'settings'>, own?: FormSize | null): { 'data-df-form'?: FormSize } {
  const size = own ?? form.settings.size
  return size && size !== 'md' ? { 'data-df-form': size } : {}
}

/** The respondent's own form size (the public form's size control): one key per device, for
 * every form. Private browsing or blocked storage just forgets it. */
const SIZE_KEY = 'justforms.formSize'

export function storedFormSize(): FormSize | null {
  try {
    const v = localStorage.getItem(SIZE_KEY)
    return v === 'sm' || v === 'md' || v === 'lg' ? v : null
  } catch {
    return null
  }
}

export function storeFormSize(size: FormSize): void {
  try {
    localStorage.setItem(SIZE_KEY, size)
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
}

/** Types whose control is a group of options (labelled by a legend, not a <label for>). */
export function isGroupControl(field: FieldElement): boolean {
  return (
    (field.type === 'single_choice' && field.display !== 'dropdown') ||
    field.type === 'multi_choice' ||
    field.type === 'yes_no' ||
    field.type === 'rating'
  )
}

/**
 * A group (radio cards, checkboxes) is checked when focus leaves the group, not when focus enters
 * it or moves between its options: no error before the respondent has had a chance to answer.
 */
export function leaveGroup(blur: () => void) {
  return (e: { currentTarget: HTMLElement; relatedTarget: EventTarget | null }) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) blur()
  }
}

/** Starts loading the lazy controls a form uses, so they are ready when their page shows. */
export function prefetchControls(types: Set<string>): void {
  if (types.has('rating')) void import('./rating')
  if (types.has('phone')) void import('./phone')
  if (types.has('multi_choice')) void import('./multi-choice')
  if (types.has('file')) void import('./file-upload')
  if (types.has('signature')) void import('./signature-pad')
}

/**
 * Answers with every top-level repeater padded to `minRows` empty rows: the rows the renderer
 * shows before anything is typed. The rule engine then marks their required questions, so Next
 * checks them the way the server does (`pad_repeaters` in backend/app/validation/answers.py).
 */
export function padToMinRows<A extends Record<string, unknown>>(
  elements: Iterable<{ element: Element; repeaterId: string | null }>,
  answers: A,
): A {
  let out: Record<string, unknown> | null = null
  for (const { element: el, repeaterId } of elements) {
    if (el.kind !== 'repeater' || repeaterId !== null || !el.minRows) continue
    const rows = answers[el.id]
    if (rows !== undefined && rows !== null && !Array.isArray(rows)) continue
    const have = Array.isArray(rows) ? rows : []
    if (have.length >= el.minRows) continue
    out ??= { ...answers }
    out[el.id] = [...have, ...Array.from({ length: el.minRows - have.length }, () => ({}))]
  }
  return (out ?? answers) as A
}

export interface Placement {
  /** The block's own direction and language (from its text). */
  dir: TextDirection
  lang: 'dv' | 'en'
  /** The alignment mode: `auto` (each paragraph to its own direction) or an explicit side. */
  align: TextAlign
  /** Text alignment. Physical for left/right so nested runs in the other direction keep it;
   * `start` for auto, so each nested paragraph starts at its own edge. */
  text: CSSProperties
  /** For width-capped blocks (help text, paragraphs): also moves the box to that side. */
  block: CSSProperties
}

/**
 * Where a block of form text sits: its direction from its own text (falling back to the
 * sheet's), aligned by the element's `align`, else the form default (`settings.align`).
 */
export function placement(
  text: string | null | undefined,
  align: TextAlign | null | undefined,
  formAlign: TextAlign | null | undefined,
  fallback: TextDirection = 'ltr',
): Placement {
  const dir = textDirection(text, fallback)
  const explicit = [align, formAlign].find((a) => a !== undefined && a !== null)
  const side = resolveAlign(align, formAlign, dir)
  // Justify sits at the start edge like auto for one-line texts (labels, titles); paragraphs
  // (Markdown, FormLines) justify their wrapped lines from `align`.
  const auto = explicit === undefined || explicit === 'auto' || explicit === 'justify'
  const text_: CSSProperties = { textAlign: auto ? 'start' : side }
  const block: CSSProperties =
    side === 'center'
      ? { ...text_, marginInline: 'auto' }
      : auto
        ? text_
        : { ...text_, [side === 'left' ? 'marginRight' : 'marginLeft']: 'auto' }
  const mode: TextAlign = explicit === 'justify' ? 'justify' : auto ? 'auto' : side
  return { dir, lang: textLang(text), align: mode, text: text_, block }
}
