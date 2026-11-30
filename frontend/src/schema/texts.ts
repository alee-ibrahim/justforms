/**
 * The two parts of a form text (docs/DESIGN.md §16). Every translatable text `x` (a label, a
 * title, an option's label…) has an optional Dhivehi twin `xDv`: the primary part is usually
 * English, the twin is Dhivehi, and either may be empty. Shown together they sit in one row,
 * English at the left and Dhivehi at the right, stacked when there isn't room (`FormText dv`).
 *
 * Twin of backend/app/schemas/bilingual.py. Kept small: the public form imports it; the
 * studio-only helpers (splitPair, withDv, plainField) live in text-parts.ts.
 */
import { stripInline } from './markup'

export const SEPARATOR = ' / '

/**
 * Both parts as one plain string ("Full name / ފުރިހަމަ ނަން") for slots that can't hold two
 * blocks (studio lists, a native `<option>`, an accessible name). Either part alone when the
 * other is empty. Plain text: inline markup (`**bold**`, `*italic*`) is dropped.
 */
export function joinText(text: string | null | undefined, dv: string | null | undefined, sep = SEPARATOR): string {
  const a = stripInline(typeof text === 'string' ? text.trim() : '')
  const b = stripInline(typeof dv === 'string' ? dv.trim() : '')
  return a && b ? `${a}${sep}${b}` : a || b
}

/**
 * A field's (or option's) label as one plain string: both parts joined, or the Dhivehi part
 * alone for an all-Dhivehi label (whose `label` is empty).
 */
export function labelText(item: { label?: string | null; labelDv?: string | null }): string {
  return joinText(item.label, item.labelDv)
}

/** The part a block takes its direction from: the primary part, else the Dhivehi one. */
export function leadText(text: string | null | undefined, dv: string | null | undefined): string {
  return typeof text === 'string' && text.trim() ? text : typeof dv === 'string' ? dv : ''
}

/** True when both parts are set (shown as a pair). */
export function isPair(text: string | null | undefined, dv: string | null | undefined): boolean {
  return !!text?.trim() && !!dv?.trim()
}
