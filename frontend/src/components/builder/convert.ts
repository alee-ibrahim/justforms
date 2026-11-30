/**
 * "Turn into": change a question's type in place. The key, label, help text, required flag,
 * alignment, width, logic and (between choice types) the options carry over; settings the new
 * type has no place for are dropped. Rules that read the question are rewritten for the new
 * type ("contains" becomes "is" when multi choice turns into single choice); a rule that can't
 * be rewritten is removed, and the builder confirms that first.
 *
 * Only types whose answers have a related shape are offered: text-like questions among
 * themselves (strings), and the choice questions among themselves (option values). Answers
 * already submitted are never rewritten: each response stays tied to the version it was filled
 * against, and the response views read a single value and a list alike.
 */
import { CUSTOM_ID, ID_PRESETS } from '@/renderer/id-presets'
import type { Condition, Element, FieldCondition, FieldElement, Form, NavigationRule, Op, Page } from '@/schema'

import type { BlockType } from './tree'

/** A type a question can turn into: a block type, or the dropdown form of single choice. */
export type ConvertTarget = Extract<
  BlockType,
  'short_text' | 'long_text' | 'email' | 'phone' | 'id_number' | 'single_choice' | 'multi_choice'
> | 'dropdown'

const TEXT_TARGETS: ConvertTarget[] = ['short_text', 'long_text', 'email', 'phone', 'id_number']
const CHOICE_TARGETS: ConvertTarget[] = ['single_choice', 'dropdown', 'multi_choice']

export const TARGET_LABELS: Record<ConvertTarget, string> = {
  short_text: 'Short answer',
  long_text: 'Long answer',
  email: 'Email',
  phone: 'Phone',
  id_number: 'ID number',
  single_choice: 'Single choice',
  dropdown: 'Dropdown',
  multi_choice: 'Multi choice',
}

/** What the question is now, in `ConvertTarget` terms (null: it can't be converted). */
export function convertKind(el: Element): ConvertTarget | null {
  if (el.kind !== 'field') return null
  switch (el.type) {
    case 'short_text':
      return el.idPreset ? 'id_number' : 'short_text'
    case 'single_choice':
      return el.display === 'dropdown' ? 'dropdown' : 'single_choice'
    case 'long_text':
    case 'email':
    case 'phone':
    case 'multi_choice':
      return el.type
    default:
      return null
  }
}

/** The types this question can turn into, in menu order. */
export function convertTargets(el: Element): ConvertTarget[] {
  const kind = convertKind(el)
  if (!kind) return []
  const group = TEXT_TARGETS.includes(kind) ? TEXT_TARGETS : CHOICE_TARGETS
  return group.filter((t) => t !== kind)
}

const SHORT_TEXT_MAX = 10_000

/** Properties every field has; they carry over to any type. */
const COMMON = [
  'kind',
  'id',
  'label',
  'labelDv',
  'description',
  'descriptionDv',
  'placeholder',
  'placeholderDv',
  'required',
  'requiredIf',
  'prefillParam',
  'sensitive',
  'width',
  'align',
  'visibleIf',
] as const

type Loose = Record<string, unknown>

/** The field as the new type, plus the settings that had to go (for the confirmation). */
export function convertElement(field: FieldElement, target: ConvertTarget): { field: FieldElement; lost: string[] } {
  const src = field as unknown as Loose
  const out: Loose = {}
  for (const key of COMMON) if (src[key] !== undefined) out[key] = src[key]
  const lost: string[] = []
  const from = convertKind(field)
  const isText = TEXT_TARGETS.includes(target)

  if (!isText && (out.placeholder !== undefined || out.placeholderDv !== undefined)) {
    delete out.placeholder
    delete out.placeholderDv
    if (String(src.placeholder ?? '').trim() || String(src.placeholderDv ?? '').trim()) lost.push('placeholder')
  }

  // Text-length limit: short and long answers both have one (short ones up to 10,000).
  const maxLength = typeof src.maxLength === 'number' ? src.maxLength : undefined
  // A custom ID number or a plain short answer keeps its own pattern check.
  const ownPattern =
    field.type === 'short_text' && (!field.idPreset || field.idPreset === CUSTOM_ID) && field.pattern ? field : null

  switch (target) {
    case 'short_text':
      out.type = 'short_text'
      if (maxLength !== undefined) out.maxLength = Math.min(maxLength, SHORT_TEXT_MAX)
      if (ownPattern) {
        out.pattern = ownPattern.pattern
        if (ownPattern.patternMessage !== undefined) out.patternMessage = ownPattern.patternMessage
        if (ownPattern.patternMessageDv !== undefined) out.patternMessageDv = ownPattern.patternMessageDv
      }
      break
    case 'long_text':
      out.type = 'long_text'
      if (maxLength !== undefined) out.maxLength = maxLength
      break
    case 'email':
    case 'phone':
      out.type = target
      break
    case 'id_number': {
      out.type = 'short_text'
      if (ownPattern) {
        // Keep the owner's own check as a custom ID format.
        out.idPreset = CUSTOM_ID
        out.pattern = ownPattern.pattern
        if (ownPattern.patternMessage !== undefined) out.patternMessage = ownPattern.patternMessage
        if (ownPattern.patternMessageDv !== undefined) out.patternMessageDv = ownPattern.patternMessageDv
        if (maxLength !== undefined) out.maxLength = Math.min(maxLength, SHORT_TEXT_MAX)
      } else {
        const preset = ID_PRESETS[0]
        out.idPreset = preset?.id ?? CUSTOM_ID
        if (preset?.sensitive) out.sensitive = true
      }
      break
    }
    case 'single_choice':
    case 'dropdown':
      out.type = 'single_choice'
      out.options = src.options
      if (target === 'dropdown') out.display = 'dropdown'
      if (src.allowOther) out.allowOther = true
      break
    case 'multi_choice':
      out.type = 'multi_choice'
      out.options = src.options
      break
  }

  // What the old type had that the new one doesn't.
  if (src.pattern && out.pattern === undefined) lost.push('pattern check')
  if (maxLength !== undefined && out.maxLength === undefined) lost.push('length limit')
  else if (maxLength !== undefined && out.maxLength !== maxLength) lost.push(`length limit above ${SHORT_TEXT_MAX.toLocaleString('en')}`)
  if (src.defaultCountry && target !== 'phone') lost.push('default country')
  if (src.rows && target !== 'long_text') lost.push('box height')
  if (from === 'id_number' && field.type === 'short_text' && field.idPreset !== CUSTOM_ID && target !== 'id_number')
    lost.push('ID format')
  if (src.allowOther && out.allowOther === undefined) lost.push("'Other' answer")
  if ((src.minSelected != null || src.maxSelected != null) && target !== 'multi_choice') lost.push('selection limits')
  return { field: out as unknown as FieldElement, lost }
}

// -- logic -----------------------------------------------------------------------------------

type Shape = 'text' | 'single' | 'multi'

function shapeOf(t: ConvertTarget): Shape {
  return t === 'multi_choice' ? 'multi' : t === 'single_choice' || t === 'dropdown' ? 'single' : 'text'
}

/** True when new answers will have another shape (one value vs a list) than old ones. */
export function answerShapeChanges(el: Element, target: ConvertTarget): boolean {
  const kind = convertKind(el)
  return kind !== null && shapeOf(kind) !== shapeOf(target)
}

/** A condition on the question rewritten for its new shape; null when it has no equivalent. */
export function convertLeaf(leaf: FieldCondition, from: Shape, to: Shape): Condition | null {
  if (from === to || leaf.op === 'empty' || leaf.op === 'not_empty') return leaf
  const field = leaf.field
  const value = leaf.value as unknown
  const make = (op: Op, v?: unknown): Condition =>
    (v === undefined ? { field, op } : { field, op, value: v }) as FieldCondition
  if (from === 'multi' && to === 'single') {
    if (leaf.op === 'contains') return make('eq', value)
    if (leaf.op === 'not_contains') return make('neq', value)
    // "has at least 1 selected" is "is not empty"; "has exactly / at most 0" is "is empty".
    if (leaf.op === 'count_gte' && value === 1) return make('not_empty')
    if ((leaf.op === 'count_eq' || leaf.op === 'count_lte') && value === 0) return make('empty')
    return null
  }
  if (from === 'single' && to === 'multi') {
    if (leaf.op === 'eq') return make('contains', value)
    if (leaf.op === 'neq') return make('not_contains', value)
    if ((leaf.op === 'in' || leaf.op === 'not_in') && Array.isArray(value)) {
      const parts = value.map((v: unknown) => make(leaf.op === 'in' ? 'contains' : 'not_contains', v))
      if (parts.length === 1) return parts[0]
      return leaf.op === 'in' ? { any: parts } : { all: parts }
    }
    return null
  }
  return null // text and choice types never convert into each other
}

/** `cond` with every leaf on `id` rewritten; `null` result means the rule must go. */
function convertCondition(cond: Condition, id: string, from: Shape, to: Shape): { cond: Condition | null; changed: boolean } {
  if ('field' in cond) {
    if (cond.field !== id) return { cond, changed: false }
    const next = convertLeaf(cond, from, to)
    return { cond: next, changed: next !== cond }
  }
  const list = 'all' in cond ? cond.all : 'any' in cond ? cond.any : [cond.not]
  let changed = false
  const parts: Condition[] = []
  for (const part of list) {
    const r = convertCondition(part, id, from, to)
    if (r.cond === null) return { cond: null, changed: true }
    changed ||= r.changed
    parts.push(r.cond)
  }
  if (!changed) return { cond, changed: false }
  const next: Condition = 'all' in cond ? { all: parts } : 'any' in cond ? { any: parts } : { not: parts[0] }
  return { cond: next, changed: true }
}

export interface ConvertReport {
  /** Rules rewritten for the new type. */
  adjusted: number
  /** Rules dropped because they have no equivalent ("has at least 3 selected" on a single choice). */
  removed: { ownerId: string; kind: 'visibleIf' | 'requiredIf' | 'next' }[]
  /** Settings of the old type that the new one has no place for. */
  lost: string[]
}

/** Turn question `id` into `target`, rewriting the rules that read it. */
export function convertField(form: Form, id: string, target: ConvertTarget): { form: Form; report: ConvertReport } {
  const report: ConvertReport = { adjusted: 0, removed: [], lost: [] }
  let source: FieldElement | null = null
  const find = (els: Element[]) => {
    for (const el of els) {
      if (el.id === id && el.kind === 'field') source = el
      else if (el.kind === 'section' || el.kind === 'repeater') find(el.elements ?? [])
    }
  }
  form.pages.forEach((p) => find(p.elements ?? []))
  const field = source as FieldElement | null
  const kind = field ? convertKind(field) : null
  if (!field || !kind || !convertTargets(field).includes(target)) return { form, report }

  const from = shapeOf(kind)
  const to = shapeOf(target)
  const converted = convertElement(field, target)
  report.lost = converted.lost

  const fix = (cond: Condition | null | undefined, ownerId: string, ruleKind: ConvertReport['removed'][number]['kind']) => {
    if (!cond) return cond
    const r = convertCondition(cond, id, from, to)
    if (r.cond === null) report.removed.push({ ownerId, kind: ruleKind })
    else if (r.changed) report.adjusted++
    return r.cond
  }
  const withRules = <T extends Element | Page>(x: T, ownerId: string): T => {
    const out = { ...x } as T & { visibleIf?: Condition | null; requiredIf?: Condition | null }
    if (out.visibleIf) {
      const next = fix(out.visibleIf, ownerId, 'visibleIf')
      if (next) out.visibleIf = next
      else delete out.visibleIf
    }
    if ('kind' in out && out.kind === 'field' && out.requiredIf) {
      const next = fix(out.requiredIf, ownerId, 'requiredIf')
      if (next) out.requiredIf = next
      else delete out.requiredIf
    }
    return out
  }
  const walk = (els: Element[]): Element[] =>
    els.map((el) => {
      const base = el.id === id ? converted.field : el
      const out = withRules(base, el.id)
      if (out.kind === 'section' || out.kind === 'repeater') return { ...out, elements: walk(out.elements ?? []) }
      return out
    })
  const pages = form.pages.map((page) => {
    const out = withRules(page, page.id)
    const next: NavigationRule[] = []
    for (const rule of page.next ?? []) {
      const cond = fix(rule.if, page.id, 'next')
      if (cond) next.push(cond === rule.if ? rule : { ...rule, if: cond })
    }
    return { ...out, ...(page.next ? { next } : {}), elements: walk(page.elements ?? []) }
  })
  return { form: { ...form, pages: pages as Form['pages'] }, report }
}
