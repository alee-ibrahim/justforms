/**
 * A form text edited in the inspector as its two parts (docs/DESIGN.md §16): an English box
 * (left to right) and a Dhivehi box (right to left, Thaana face and size). Both are official
 * shadcn input groups around a textarea that grows with its text (`field-sizing: content`), so
 * long titles and labels wrap instead of scrolling sideways. One-line texts take no line breaks
 * (Enter is ignored, pasted breaks become spaces).
 *
 * Dhivehi is typed with the device's own keyboard; each box only follows what is typed. A mixed
 * text typed or pasted into the English box while the Dhivehi box is empty ("Yes ޔާހެއް") is moved
 * into its two parts when the box is left (`splitPair`).
 */
import { type ReactNode, useState } from 'react'

import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { InputGroup, InputGroupAddon, InputGroupText, InputGroupTextarea } from '@/components/ui/input-group'
import { cn } from '@/lib/utils'
import { PER_LINE } from '@/schema/direction'

import { blockEnter, oneLine, settle } from './bilingual-typing'
import { contentTyping } from './content-typing'
import { RichBox } from './rich-box'
import { useBuilder } from './store'

export function BilingualField({
  id,
  label,
  value,
  dv,
  onChange,
  multiline,
  description,
  error,
  placeholder,
  rich,
}: {
  id: string
  label: string
  value: string
  dv: string
  onChange: (text: string, dv: string) => void
  multiline?: boolean
  description?: ReactNode
  error?: string | null
  placeholder?: string
  /** Takes inline markup: edited formatted (bold, italic) with the toolbar (`RichBox`). */
  rich?: boolean
}) {
  const publishTried = useBuilder((s) => s.publishTried)
  // Missing text is flagged quietly on the canvas at once; the red error waits until the field
  // was left once or Publish was tried.
  const [touched, setTouched] = useState(false)
  const shown = error && (touched || publishTried) ? error : null
  const clean = (text: string) => (multiline ? text : oneLine(text))
  // Compact boxes: the part is named by a small tag at the box's end, not a row of its own.
  const box = cn('min-h-0 py-1.5 text-base md:text-base', multiline ? cn('min-h-14', PER_LINE) : '')
  const tag = (name: string) => (
    <InputGroupAddon align="inline-end" lang="en" dir="ltr" className="self-start pt-2 pe-2.5">
      <InputGroupText className="text-xs" aria-hidden>
        {name}
      </InputGroupText>
    </InputGroupAddon>
  )
  return (
    <Field
      data-invalid={shown ? true : undefined}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        setTouched(true)
        const parts = settle(value, dv)
        if (parts) onChange(parts.text, parts.dv)
      }}
    >
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {rich ? (
        <div className="flex flex-col gap-1.5">
          <RichBox
            id={id}
            value={value}
            hint="ltr"
            multiline={multiline}
            label={`${label}, English`}
            placeholder={placeholder}
            invalid={!!shown}
            end={tag('EN')}
            onChange={(text) => onChange(clean(text), dv)}
          />
          <RichBox
            id={`${id}-dv`}
            value={dv}
            hint="rtl"
            dv
            multiline={multiline}
            label={`${label}, Dhivehi`}
            end={tag('DV')}
            onChange={(text) => onChange(value, clean(text))}
          />
        </div>
      ) : (
      <div className="flex flex-col gap-1.5">
        <InputGroup>
          <InputGroupTextarea
            id={id}
            rows={1}
            {...contentTyping(value, 'ltr')}
            value={value}
            placeholder={placeholder}
            aria-invalid={shown ? true : undefined}
            aria-label={`${label}, English`}
            className={box}
            onKeyDown={multiline ? undefined : blockEnter}
            onChange={(e) => onChange(clean(e.target.value), dv)}
          />
          {tag('EN')}
        </InputGroup>
        <InputGroup>
          <InputGroupTextarea
            id={`${id}-dv`}
            rows={1}
            dir={dv.trim() ? contentTyping(dv, 'rtl').dir : 'rtl'}
            lang="dv"
            value={dv}
            aria-label={`${label}, Dhivehi`}
            className={box}
            onKeyDown={multiline ? undefined : blockEnter}
            onChange={(e) => onChange(value, clean(e.target.value))}
          />
          {tag('DV')}
        </InputGroup>
      </div>
      )}
      {description && <FieldDescription>{description}</FieldDescription>}
      {shown && <FieldError>{shown}</FieldError>}
    </Field>
  )
}
