/**
 * The two parts of a form text (docs/DESIGN.md §16). Every translatable text `x` (a label, a
 * title, an option's label…) has an optional Dhivehi twin `xDv`: the primary part is usually
 * English, the twin is Dhivehi, and either may be empty. Shown together they sit in one row,
 * English at the left and Dhivehi at the right, stacked when there isn't room (`FormText dv`).
 *
 * Twin of backend/app/schemas/bilingual.py; both run spec/bilingual/split.json.
 */
import { bilingualParts } from '@/thaana/runs'

import { hasThaana } from './direction'

export const SEPARATOR = ' / '

/** Key of the Dhivehi part of text `key` (`label` → `labelDv`). */
export function dvKey<K extends string>(key: K): `${K}Dv` {
  return `${key}Dv`
}

/**
 * Both parts as one plain string ("Full name / ފުރިހަމަ ނަން") for slots that can't hold two
 * blocks (studio lists, a native `<option>`, an accessible name). Either part alone when the
 * other is empty.
 */
export function joinText(text: string | null | undefined, dv: string | null | undefined, sep = SEPARATOR): string {
  const a = text?.trim() ?? ''
  const b = dv?.trim() ?? ''
  return a && b ? `${a}${sep}${b}` : a || b
}

/** `obj` with the Dhivehi part of text `key` set to `dv`, or removed when `dv` is blank. */
export function withDv<T extends object>(obj: T, key: string, dv: string | null | undefined): T {
  const out = { ...obj } as Record<string, unknown>
  if (dv?.trim()) out[`${key}Dv`] = dv
  else delete out[`${key}Dv`]
  return out as T
}

/** The part a block takes its direction from: the primary part, else the Dhivehi one. */
export function leadText(text: string | null | undefined, dv: string | null | undefined): string {
  return text?.trim() ? text : (dv ?? '')
}

/** True when both parts are set (shown as a pair). */
export function isPair(text: string | null | undefined, dv: string | null | undefined): boolean {
  return !!text?.trim() && !!dv?.trim()
}

/**
 * A question with its label and option labels joined into one plain string each ("Name / ނަން"),
 * for studio lists, tables and filters that show one line of text per question or option.
 */
export function plainField<F extends { label: string; labelDv?: string | null }>(field: F): F {
  const out = { ...field, label: joinText(field.label, field.labelDv) }
  const options = (field as { options?: { label: string; labelDv?: string | null }[] }).options
  if (Array.isArray(options))
    (out as { options?: unknown }).options = options.map((o) => ({ ...o, label: joinText(o.label, o.labelDv) }))
  return out
}

const LINE_BREAK = /\r\n|\r|\n/
const THAANA = /[ހ-޿]/
const LETTER = /\p{L}/u

function lineScript(line: string): 'thaana' | 'latin' | 'mixed' | null {
  let thaana = false
  let latin = false
  for (const ch of line) {
    if (THAANA.test(ch)) thaana = true
    else if (LETTER.test(ch)) latin = true
  }
  if (thaana && latin) return 'mixed'
  return thaana ? 'thaana' : latin ? 'latin' : null
}

function splitLines(lines: string[]): { text: string; dv: string } | null {
  const scripts = lines.map(lineScript)
  if (scripts.includes('mixed')) return null
  const strong = scripts.flatMap((s, i) => (s ? [{ i, s }] : []))
  const cuts = strong.filter((x, k) => k > 0 && x.s !== strong[k - 1].s)
  if (cuts.length !== 1) return null
  const first = lines.slice(0, cuts[0].i).join('\n').trim()
  const second = lines.slice(cuts[0].i).join('\n').trim()
  return strong[0].s === 'latin' ? { text: first, dv: second } : { text: second, dv: first }
}

/**
 * `{ text, dv }` (English, Dhivehi) for a text that is cleanly one English block and one Dhivehi
 * block, either order: a one-line text ("Yes ޔާހެއް", "ނަން / Name", `bilingualParts`) or a
 * multi-line text whose English lines all come before (or after) its Dhivehi lines. `null`
 * otherwise (one script, a Dhivehi sentence with an English name in it, a line mixing both
 * scripts in a multi-line text). Twin of `split_pair`; vectors `split`.
 */
export function splitPair(text: string | null | undefined): { text: string; dv: string } | null {
  if (!text || !hasThaana(text)) return null
  if (LINE_BREAK.test(text)) return splitLines(text.split(LINE_BREAK))
  const parts = bilingualParts(text)
  return parts ? { text: parts.ltr, dv: parts.rtl } : null
}
