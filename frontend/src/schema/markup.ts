/**
 * Inline markup in one-line form texts (labels, titles, option labels, headings): `**bold**` and
 * `*italic*` (docs/DESIGN.md §16.6). A marker pair must hug non-space, non-star text on both
 * sides, so a typed required star ("Name *") or "2 * 3" stays literal; no nesting, links or
 * escapes. Multi-line texts (help, paragraphs) keep their restricted Markdown (`Markdown`).
 *
 * Twin of backend/app/text/markup.py; both run spec/markup/inline.json. Kept tiny: the public
 * form imports it.
 */
export interface InlineRun {
  text: string
  b?: boolean
  i?: boolean
}

const MARKUP = /\*\*([^\s*](?:[^*]*?[^\s*])?)\*\*|\*([^\s*](?:[^*]*?[^\s*])?)\*/g

/** `text` as runs: plain, bold (`b`) or italic (`i`). */
export function parseInline(text: string | null | undefined): InlineRun[] {
  const out: InlineRun[] = []
  // split() with the pattern's two groups: [plain, bold, italic, plain, bold, italic, …, plain].
  const p = (text ?? '').split(MARKUP)
  for (let k = 0; k < p.length; k += 3) {
    if (p[k]) out.push({ text: p[k] })
    if (p[k + 1] !== undefined) out.push({ text: p[k + 1], b: true })
    else if (p[k + 2] !== undefined) out.push({ text: p[k + 2], i: true })
  }
  return out
}

/** True when `text` has at least one bold or italic run. */
export function hasInline(text: string | null | undefined): boolean {
  return parseInline(text).some((r) => r.b || r.i)
}

/** `text` without its markup (plain-text slots: accessible names, native options, exports). */
export function stripInline(text: string): string {
  return text.replace(MARKUP, '$1$2')
}

/** Runs back to markup (the builder's rich editor). Adjacent runs with the same marks merge. */
export function toInline(runs: InlineRun[]): string {
  const merged: InlineRun[] = []
  for (const r of runs) {
    if (!r.text) continue
    const last = merged[merged.length - 1]
    if (last && !!last.b === !!r.b && !!last.i === !!r.i) last.text += r.text
    else merged.push({ ...r })
  }
  return merged
    .map((r) => {
      if (!r.b && !r.i) return r.text
      // Markers must hug text: spaces at the run's edges go outside them.
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text)
      const [, lead = '', body = '', trail = ''] = m ?? []
      if (!body) return r.text
      const mark = r.b ? '**' : '*'
      return `${lead}${mark}${body}${mark}${trail}`
    })
    .join('')
}
