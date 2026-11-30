/**
 * Form-wide alignment (builder only): count the elements and pages that override the form
 * default (`align` set), and apply one alignment to the whole form at once — `settings.align`
 * takes the value and every element/page override is cleared. The title alignment
 * (`settings.titleAlign`) is its own setting and is left alone.
 */
import type { Element, Form, Page } from '@/schema'
import type { TextAlign } from '@/schema/direction'

export interface AlignOverrides {
  questions: number
  blocks: number
  sections: number
  repeaters: number
  pages: number
  total: number
}

const hasAlign = (x: { align?: TextAlign | null }) => x.align !== undefined && x.align !== null

/** How many elements and pages carry their own alignment. */
export function alignOverrides(form: Form): AlignOverrides {
  const out: AlignOverrides = { questions: 0, blocks: 0, sections: 0, repeaters: 0, pages: 0, total: 0 }
  const walk = (els: Element[]) =>
    els.forEach((el) => {
      if (hasAlign(el)) {
        if (el.kind === 'field') out.questions++
        else if (el.kind === 'content') out.blocks++
        else if (el.kind === 'section') out.sections++
        else out.repeaters++
        out.total++
      }
      if (el.kind === 'section' || el.kind === 'repeater') walk(el.elements ?? [])
    })
  form.pages.forEach((p) => {
    if (hasAlign(p)) {
      out.pages++
      out.total++
    }
    walk(p.elements ?? [])
  })
  return out
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "3 questions and 1 page" (empty when nothing overrides). */
export function overridesText(o: AlignOverrides): string {
  const parts = [
    o.questions && plural(o.questions, 'question', 'questions'),
    o.blocks && plural(o.blocks, 'text block', 'text blocks'),
    o.sections && plural(o.sections, 'section', 'sections'),
    o.repeaters && plural(o.repeaters, 'repeater', 'repeaters'),
    o.pages && plural(o.pages, 'page', 'pages'),
  ].filter((p): p is string => !!p)
  if (parts.length < 2) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

function stripAlign<T extends { align?: TextAlign | null }>(x: T): T {
  if (!('align' in x)) return x
  const { align: _, ...rest } = x
  return rest as T
}

function stripList(els: Element[]): Element[] {
  return els.map((el) => {
    const bare = stripAlign(el)
    return bare.kind === 'section' || bare.kind === 'repeater'
      ? ({ ...bare, elements: stripList(bare.elements ?? []) } as Element)
      : bare
  })
}

/**
 * Set the form default to `align` and clear every element/page override, so everything follows
 * it. `auto` is stored as an unset `settings.align` (the schema default). Returns the same form
 * when nothing would change (no undo step).
 */
export function applyAlignToAll(form: Form, align: TextAlign): Form {
  const current = form.settings.align ?? 'auto'
  if (current === align && alignOverrides(form).total === 0) return form
  const { align: _, ...settings } = form.settings
  return {
    ...form,
    settings: align === 'auto' ? settings : { ...settings, align },
    pages: form.pages.map(
      (p): Page => ({ ...stripAlign(p), elements: stripList(p.elements ?? []) }),
    ) as Form['pages'],
  }
}
