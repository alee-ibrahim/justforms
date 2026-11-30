/**
 * Questions, sections, repeaters and content blocks (PHASE-2-SCREENS 4.5 to 4.7). The same
 * pieces render the public form and, inert, the builder canvas (WYSIWYG).
 */
import { Component, lazy, Suspense, type ReactNode } from 'react'

import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field'
import { DirectionProvider } from '@/components/ui/direction'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import type {
  ContentElement,
  Element,
  FieldElement,
  SectionElement,
} from '@/schema'

import { type AnswerPath, controlId, pathKey, useRenderer } from './context'
import { FieldControl } from './fields'
import { Markdown } from './markdown'
import { FormText } from '@/thaana/form-text'
import { stripInline } from '@/schema/markup'
import { isPair, leadText } from '@/schema/texts'

import { En } from './msg'
import { isGroupControl, placement, sizeOf, widthClass } from './util'

/** Help text may hold lists and paragraphs, so it is a div styled like FieldDescription; each
 * paragraph is capped at a reading width (`Markdown measure`) and sized from its own script
 * (`df-help` in index.css). */
export const DESCRIPTION = 'df-help text-muted-foreground'

/** Grid that pairs half-width questions on ≥ sm and stacks them on phones. */
export function QuestionGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid gap-[var(--df-space,2rem)] @min-[32rem]:grid-cols-2', className)}>{children}</div>
}

/**
 * Question types whose control has no role that takes `aria-required` (checkbox and toggle
 * groups, the date-picker and file buttons, the signature canvas): their label says "required"
 * to screen readers instead. Every other control carries `aria-required` itself.
 */
const LABEL_SAYS_REQUIRED = new Set<FieldElement['type']>(['multi_choice', 'rating', 'date', 'file', 'signature'])

export function QuestionView({
  field,
  path,
  required,
  label,
  extra,
  description,
  control: controlOverride,
}: {
  field: FieldElement
  path: AnswerPath
  required: boolean
  /** Builder: replaces the label text (inline editing). A function gets the marks that follow
   * the label (the required "*") to place after the label's primary part. */
  label?: ReactNode | ((after: ReactNode) => ReactNode)
  /** Builder: badges after the label and its required mark. */
  extra?: ReactNode
  /** Builder: replaces the help text (inline editing). */
  description?: ReactNode
  /** Builder: replaces the inert control (placeholder and options edited in place). */
  control?: ReactNode
}) {
  const ctx = useRenderer()
  const cid = controlId(path)
  const error = ctx.mode === 'fill' ? ctx.errorFor(path) : null
  const invalid = error !== null
  const labelId = `${cid}-label`
  const descId = field.description || field.descriptionDv ? `${cid}-desc` : undefined
  const errId = invalid ? `${cid}-err` : undefined
  const describedBy = [errId, descId].filter(Boolean).join(' ') || undefined
  const group = isGroupControl(field)
  // The question is one block in its label's direction (Thaana right to left, English left to
  // right), aligned by its own `align` or the form default.
  const place = placement(leadText(field.label, field.labelDv), field.align, ctx.form.settings.align, ctx.dir)
  const labelClass = cn('df-label df-question df-text-lg leading-snug', invalid && 'text-destructive')
  const labelSize = sizeOf(field, ctx.form)
  // Half-width pairs: the control sits at the bottom of the cell so a neighbour's help text or
  // badge doesn't push one input below the other.
  const half = field.width === 'half'
  const labelText = typeof label === 'function' ? null : label ?? (leadText(field.label, field.labelDv).trim() ? <FormText text={field.label} dv={field.labelDv} /> : null)
  // The label is isolated in its own direction, so a mixed label ("Island / ރަށް") is one unit
  // for bidi and the marker that follows always sits at the block's end edge, right after it,
  // instead of joining the label's last run.
  // A label with both parts: English at the left, Dhivehi at the right (stacked for an explicit
  // alignment), the marker after the English part.
  const pair = label === undefined && isPair(field.label, field.labelDv)
  // A required question's "*" is decorative: the control's `aria-required`, or the label's
  // hidden "required", tells assistive technology. A label that already ends with a typed (or
  // imported) "*" gets no second one; a bold label ("**Name**") is not a typed star.
  const labelSays = LABEL_SAYS_REQUIRED.has(field.type)
  const star = /\*\s*$/
  const typed = star.test(stripInline(field.label)) || (!field.label.trim() && star.test(stripInline(field.labelDv ?? '')))
  const after = (
    <>
      {required && !typed && (
        <span aria-hidden="true" className="text-destructive" data-slot="required-mark">
          {' *'}
        </span>
      )}
      {required && labelSays && (
        <span className="sr-only" lang="en">
          {' required'}
        </span>
      )}
      {extra}
    </>
  )
  const heading = typeof label === 'function' ? (
    label(after)
  ) : pair ? (
    <FormText text={field.label} dv={field.labelDv} split={place.align === 'auto'} end={after} />
  ) : (
    <>
      {labelText !== null && (
        <bdi dir={place.dir} data-slot="question-label">
          {labelText}
        </bdi>
      )}
      {after}
    </>
  )
  const control = (
    <FieldControl
      field={field}
      path={path}
      invalid={invalid}
      required={required && !labelSays}
      describedBy={describedBy}
      labelledBy={labelId}
    />
  )
  // Help text belongs to its label (4px under it); the control sits --df-label-gap (8px) below
  // (the frame's gap; a fieldset's legend sits outside the flex gap, hence its margin), and
  // questions are --df-space apart (24px or more), so each label reads with its field.
  const help =
    description !== undefined
      ? description
      : (field.description || field.descriptionDv) && (
          <Markdown id={descId} text={field.description ?? ''} dv={field.descriptionDv} className={DESCRIPTION} align={place.align} measure rtl={place.dir === 'rtl'} />
        )
  const body = (
    <>
      {help && <div className="-mt-1">{help}</div>}
      {invalid && (
        <FieldError id={errId} className="text-base">
          {/* System messages are English runs; a builder's own pattern message is content. */}
          {error && /[\u0780-\u07bf]/.test(error) ? error : <En>{error}</En>}
        </FieldError>
      )}
      {controlOverride !== undefined ? (
        half ? <div className="mt-auto flex flex-col gap-2">{controlOverride}</div> : controlOverride
      ) : ctx.mode === 'canvas' ? (
        // The builder canvas shows the real control, inert, so clicks select the block.
        <div inert className={cn('pointer-events-none', half && 'mt-auto')}>
          {control}
        </div>
      ) : half ? (
        <div className="mt-auto flex flex-col gap-2">{control}</div>
      ) : (
        control
      )}
    </>
  )
  // The error marker is drawn in the gutter (a pseudo-element), so the question keeps its width
  // and nothing moves when errors appear. Only the label and the message turn red: help text and
  // a signing statement must not read as part of the error.
  const frame = cn(
    'relative gap-[var(--df-label-gap)] rounded-sm transition-colors motion-reduce:transition-none data-[invalid=true]:text-foreground',
    half && 'h-full',
    invalid &&
      'before:absolute before:inset-y-0 before:-start-[15px] before:w-[3px] before:rounded-full before:bg-destructive',
    ctx.highlighted.has(field.id) && 'bg-marker-wash -mx-2 px-2 py-2',
  )
  if (group)
    return (
      <DirectionProvider dir={place.dir}>
        <FieldSet className={frame} data-invalid={invalid || undefined} dir={place.dir} lang={place.lang} style={place.text}>
          <FieldLegend id={labelId} className={cn(labelClass, 'mb-[var(--df-label-gap)] w-full')} {...labelSize}>
            {heading}
          </FieldLegend>
          {body}
        </FieldSet>
      </DirectionProvider>
    )
  return (
    <DirectionProvider dir={place.dir}>
      <Field className={frame} data-invalid={invalid || undefined} dir={place.dir} lang={place.lang} style={place.text}>
        <FieldLabel htmlFor={cid} id={labelId} className={cn(labelClass, 'block w-full')} {...labelSize}>
          {heading}
        </FieldLabel>
        {body}
      </Field>
    </DirectionProvider>
  )
}

export function ContentView({ el, placeholder }: { el: ContentElement; placeholder?: ReactNode }) {
  const { form, dir } = useRenderer()
  const place = placement(leadText(el.text, el.textDv), el.align, form.settings.align, dir)
  switch (el.contentType) {
    case 'heading':
      return (
        <h3
          dir={place.dir}
          lang={place.lang}
          style={place.text}
          {...sizeOf(el, form)}
          className={cn('df-label df-text-xl', place.lang !== 'dv' && 'tracking-tight')}
        >
          {el.text || el.textDv ? <FormText text={el.text ?? ''} dv={el.textDv} split={place.align === 'auto'} /> : placeholder}
        </h3>
      )
    case 'paragraph':
      return el.text || el.textDv ? (
        <div dir={place.dir} lang={place.lang} className="df-text-base" {...sizeOf(el, form)}>
          <Markdown text={el.text ?? ''} dv={el.textDv} align={place.align} measure rtl={place.dir === 'rtl'} />
        </div>
      ) : (
        <p className="df-text-base" dir={place.dir} style={place.text} {...sizeOf(el, form)}>
          {placeholder}
        </p>
      )
    case 'divider':
      return <Separator className="my-2" />
    case 'image':
      return placeholder ? <div className="h-24 rounded-md border border-dashed" /> : null
  }
}

export function SectionFrame({
  el,
  children,
  title,
  description,
}: {
  el: SectionElement
  children: ReactNode
  title?: ReactNode
  /** Builder: replaces the description (inline editing). */
  description?: ReactNode
}) {
  const { form, dir } = useRenderer()
  const place = placement(leadText(el.title, el.titleDv) || leadText(el.description, el.descriptionDv), el.align, form.settings.align, dir)
  // The heading block takes the section's direction; its questions each take their own.
  return (
    <FieldSet className="gap-3">
      {(title ?? (el.title || el.titleDv)) && (
        <FieldLegend
          dir={place.dir}
          lang={place.lang}
          style={place.text}
          {...sizeOf(el, form)}
          className="df-label df-text-lg mb-[var(--df-label-gap)] w-full leading-snug"
        >
          {title ?? <FormText text={el.title ?? ''} dv={el.titleDv} split={place.align === 'auto'} />}
        </FieldLegend>
      )}
      {description !== undefined ? (
        description
      ) : (
        (el.description || el.descriptionDv) && (
          <div dir={place.dir} lang={place.lang}>
            <Markdown text={el.description ?? ''} dv={el.descriptionDv} className={DESCRIPTION} align={place.align} measure rtl={place.dir === 'rtl'} />
          </div>
        )
      )}
      <FieldGroup className="gap-[var(--df-space,2rem)] @min-[32rem]:border-s @min-[32rem]:ps-4">{children}</FieldGroup>
    </FieldSet>
  )
}

// Repeaters are uncommon: their frame (cards, add and remove buttons) is a lazy chunk.
const RepeaterFrame = lazy(() => import('./repeater').then((m) => ({ default: m.RepeaterFrame })))

/**
 * One element that fails to render can't blank the whole form: its answer is cleared and it
 * renders again once, then a note takes its place. The error is still reported.
 */
class Guard extends Component<{ children: ReactNode; reset: () => void }, { failed: boolean; retried: boolean }> {
  state = { failed: false, retried: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    globalThis.reportError?.(error)
    if (this.state.retried) return
    this.props.reset()
    this.setState({ failed: false, retried: true })
  }
  render() {
    return this.state.failed ? <En>{"This question couldn't be shown."}</En> : this.props.children
  }
}

/** Fill mode: renders the visible elements of a list (optionally inside a repeater row). */
export function FillElements({
  elements,
  scope,
}: {
  elements: Element[]
  scope?: { repeater: string; row: number }
}) {
  const ctx = useRenderer()
  const visible = elements.filter((el) => ctx.isVisible(el.id, scope))
  return (
    <QuestionGrid>
      {visible.map((el) => (
        <div key={el.id} className={cn('min-w-0', widthClass(el), el.kind === 'field' && el.type === 'hidden' && 'hidden')}>
          <Guard reset={() => ctx.setValue(scope ? { id: el.id, ...scope } : { id: el.id }, undefined)}>
            <FillElement el={el} scope={scope} />
          </Guard>
        </div>
      ))}
    </QuestionGrid>
  )
}

function FillElement({ el, scope }: { el: Element; scope?: { repeater: string; row: number } }) {
  const ctx = useRenderer()
  switch (el.kind) {
    case 'field': {
      if (el.type === 'hidden') return null
      const path: AnswerPath = scope ? { id: el.id, ...scope } : { id: el.id }
      return <QuestionView key={pathKey(path)} field={el} path={path} required={ctx.isRequired(el.id, scope)} />
    }
    case 'content':
      return <ContentView el={el} />
    case 'section':
      return (
        <SectionFrame el={el}>
          <FillElements elements={el.elements ?? []} scope={scope} />
        </SectionFrame>
      )
    case 'repeater':
      return (
        <Suspense fallback={null}>
          <RepeaterFrame
            el={el}
            renderRow={(row) => (
              <FillElements elements={el.elements ?? []} scope={{ repeater: el.id, row }} />
            )}
          />
        </Suspense>
      )
  }
}
