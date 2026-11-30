/**
 * Inline form text that may mix English and Dhivehi ("Name / ނަން"). The surrounding element
 * carries the text's own `lang`/`dir` (`textProps`); here, runs in the *other* script are
 * marked so they get their own face and are isolated for bidi: Thaana runs inside English text
 * get `lang="dv" dir="rtl"`, Latin runs inside Dhivehi text `lang="en" dir="ltr"`.
 */
import { Fragment, type ReactNode } from 'react'

import { isMultiline, paragraphStyle, textDirection, textLang, textLines, type TextAlign, type TextDirection } from '@/schema/direction'
import { type InlineRun, parseInline } from '@/schema/markup'

import { displayText, isolateNumbers } from './display'
import { isMixed, isolateRuns } from './runs'

/**
 * One form text: its primary part `text` and, optionally, its Dhivehi part `dv` (`labelDv`
 * next to `label`, docs/DESIGN.md §16). With both parts set:
 *
 * - `split` (alignment `auto`): one row, the primary (English) part at the left and the Dhivehi
 *   part at the right; it wraps to English on top, Dhivehi below at the right, when there isn't
 *   room (`Bilingual`). `'inline'`: a row as wide as its parts (buttons).
 * - otherwise (an explicit left/center/right/justify): the parts stacked, English on top, both
 *   aligned as chosen (`Bilingual stacked`).
 *
 * `end` follows the primary part (the required "*"). A text with one part is shown on its own;
 * runs of the other script inside it are marked (`Isolated`). A mixed text in one part is never
 * split here: the parts are data (the builder and the upgrade to schemaVersion 3 split it).
 */
export function FormText({
  text,
  dv,
  dir,
  split,
  end,
}: {
  text: string
  dv?: string | null
  dir?: TextDirection
  split?: boolean | 'inline'
  end?: ReactNode
}): ReactNode {
  const second = dv?.trim() ? dv : ''
  if (second && text.trim()) {
    const parts = { ltr: text, rtl: second }
    return <Bilingual parts={parts} inline={split === 'inline'} stacked={!split} end={end} />
  }
  const one = text.trim() ? text : second
  const base = dir ?? textDirection(one)
  const runs = parseInline(one)
  const body = runs.some((r) => r.b || r.i) ? <Marked runs={runs} dir={base} /> : <Plain text={one} dir={base} />
  return end === undefined ? body : <>{body}{end}</>
}

/** One run of form text: numbers isolated in right-to-left text, other-script runs marked. */
function Plain({ text, dir }: { text: string; dir: TextDirection }): ReactNode {
  const shown = dir === 'rtl' ? isolateNumbers(text) : displayText(text)
  return isMixed(text) ? <Isolated text={shown} dir={dir} /> : shown
}

/** A one-line text with inline markup (`**bold**`, `*italic*`, `parseInline`). */
function Marked({ runs, dir }: { runs: InlineRun[]; dir: TextDirection }): ReactNode {
  return runs.map((run, i) => {
    const body = <Plain text={run.text} dir={dir} />
    return run.b ? <strong key={i}>{body}</strong> : run.i ? <em key={i}>{body}</em> : <Fragment key={i}>{body}</Fragment>
  })
}

/** The two parts of a form text: the primary (usually English) one and the Dhivehi one. */
export interface TextParts {
  ltr: string
  rtl: string
}

/**
 * A text's two parts. In a row (`split`): the English part left to right at the left, the
 * Dhivehi part right to left at the right (pushed there by its end margin, in its own
 * direction, so it stays at the right when the row wraps: English on top, Dhivehi below).
 * `inline`: a row as wide as its parts (buttons, chips). Otherwise stacked, English on top,
 * both following the container's alignment. `end` follows the English part (the required "*").
 */
export function Bilingual({
  parts,
  end,
  inline,
  stacked,
}: {
  parts: TextParts
  end?: ReactNode
  inline?: boolean
  stacked?: boolean
}): ReactNode {
  const dir = textDirection(parts.ltr)
  return (
    <span
      dir={stacked ? undefined : 'ltr'}
      data-slot="bilingual"
      data-stacked={stacked ? '' : undefined}
      className={
        stacked
          ? 'flex w-full flex-col gap-1'
          : inline
            ? 'inline-flex flex-wrap items-baseline gap-x-2'
            : 'flex w-full flex-wrap items-baseline gap-x-6 gap-y-1'
      }
    >
      <span dir={dir} lang={textLang(parts.ltr)} className={stacked ? 'block' : 'min-w-0 text-start'} data-part="ltr">
        <FormText text={parts.ltr} />
        {end}
      </span>
      <span
        lang="dv"
        dir="rtl"
        className={stacked ? 'block' : inline ? 'min-w-0 text-start' : 'min-w-0 me-auto text-start'}
        data-part="rtl"
      >
        <FormText text={parts.rtl} />
      </span>
    </span>
  )
}

/**
 * The two parts of a multi-line form text (help text, a paragraph, the success message) as two
 * blocks. `split` (alignment `auto`): side by side, English at the left and Dhivehi at the right;
 * a part too wide for half the row takes the whole row, so long texts stack, English on top.
 * Otherwise stacked, English on top, both following the alignment of their container.
 */
export function PairBlocks({ first, second, split }: { first: ReactNode; second: ReactNode; split?: boolean }): ReactNode {
  if (!split)
    return (
      <div data-slot="bilingual-block" data-stacked="" className="flex flex-col gap-2">
        <div data-part="ltr">{first}</div>
        <div dir="rtl" lang="dv" data-part="rtl">
          {second}
        </div>
      </div>
    )
  return (
    <div dir="ltr" data-slot="bilingual-block" className="flex flex-wrap items-start gap-x-6 gap-y-2">
      <div className="min-w-0 max-w-full" data-part="ltr">
        {first}
      </div>
      <div dir="rtl" lang="dv" className="min-w-0 max-w-full me-auto" data-part="rtl">
        {second}
      </div>
    </div>
  )
}

/**
 * `text` (already prepared for display) in a block whose direction is `dir`: runs of the other
 * script are isolated in their own direction and language (`isolateRuns`), so brackets and
 * punctuation next to them stay on the side of the surrounding text.
 */
export function Isolated({ text, dir }: { text: string; dir: TextDirection }): ReactNode {
  return isolateRuns(text, dir).map((run, i) =>
    run.dir === null ? (
      <Fragment key={i}>{run.text}</Fragment>
    ) : run.dir === 'rtl' ? (
      <span key={i} lang="dv" dir="rtl" className="df-run">
        {run.text}
      </span>
    ) : (
      <span key={i} lang="en" dir="ltr">
        {run.text}
      </span>
    ),
  )
}

/**
 * Multi-line form text in a plain-text slot (a long answer, the success message): each line
 * break-separated paragraph is a block in its own direction and language, so an English
 * paragraph followed by Dhivehi ones reads left to right, then right to left. Lines without
 * letters take the whole text's direction (`fallback` when it has none). Single-line text is
 * plain `FormText` in its container's direction.
 *
 * `align`: `auto` aligns each paragraph to its own start edge, left/center/right apply to all;
 * omitted, the paragraphs inherit the container's `text-align`. `measure`: cap each paragraph
 * at a reading width (36em), placed on its alignment side.
 */
export function FormLines({
  text,
  dv,
  align,
  measure,
  fallback,
}: {
  text: string
  /** The Dhivehi part: both parts are shown as a pair of blocks (`PairBlocks`). */
  dv?: string | null
  align?: TextAlign
  measure?: boolean
  fallback?: TextDirection
}): ReactNode {
  if (dv?.trim()) {
    if (!text.trim()) return <FormLines text={dv} align={align} measure={measure} fallback="rtl" />
    return (
      <PairBlocks
        split={!align || align === 'auto'}
        first={<FormLines text={text} align={align} measure={measure} fallback={fallback} />}
        second={<FormLines text={dv} align={align} measure={measure} fallback="rtl" />}
      />
    )
  }
  if (!isMultiline(text)) return <FormText text={text} />
  const style = align || measure ? paragraphStyle(align ?? 'auto', measure) : undefined
  return textLines(text, fallback).map((line, i) => (
    <span key={i} className={measure ? 'block max-w-[36em]' : 'block'} dir={line.dir} lang={line.lang} style={style}>
      {line.text.trim() ? <FormText text={line.text} /> : <br />}
    </span>
  ))
}
