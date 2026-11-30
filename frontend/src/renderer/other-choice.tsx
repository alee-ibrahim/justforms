/**
 * The "Other" choice of a choice question (`allowOther`): its own label (both parts), a help line
 * always shown right under it, and its answer box while it is chosen. A lazy chunk: most forms
 * have no "Other" choice.
 */
import { Input } from '@/components/ui/input'
import { boxLang, textDirection, type TextAlign } from '@/schema/direction'
import { joinText, leadText } from '@/schema/texts'

import { useRenderer } from './context'
import { CONTROL, OptionText } from './fields'
import { Markdown } from './markdown'
import { MSG } from './messages'
import { En } from './msg'
import { placement } from './util'

export type OtherTexts = {
  label: string
  labelDv?: string | null
  align?: TextAlign | null
  otherLabel?: string | null
  otherLabelDv?: string | null
  otherHelp?: string | null
  otherHelpDv?: string | null
  otherPlaceholder?: string | null
  otherPlaceholderDv?: string | null
}

/** The "Other" choice's text: the owner's own label (both parts), else the English "Other". */
export default function OtherText({ field }: { field: OtherTexts }) {
  if (!joinText(field.otherLabel, field.otherLabelDv)) return <En>{MSG.other}</En>
  return <OptionText field={field} option={{ label: field.otherLabel ?? '', labelDv: field.otherLabelDv }} />
}

/** The "Other" choice's own help line, always shown right under that choice. */
export function OtherHelp({ field, id }: { field: OtherTexts; id: string }) {
  const { form } = useRenderer()
  if (!joinText(field.otherHelp, field.otherHelpDv)) return null
  const place = placement(leadText(field.otherHelp, field.otherHelpDv), field.align, form.settings.align)
  return (
    <div id={id} dir={place.dir} lang={place.lang} className="-mt-1 ps-1">
      <Markdown
        text={field.otherHelp ?? ''}
        dv={field.otherHelpDv}
        className="text-base text-muted-foreground"
        align={place.align}
        measure
        rtl={place.dir === 'rtl'}
      />
    </div>
  )
}

/** The "Other" choice's answer box, shown while that choice is chosen. */
export function OtherBox({
  field,
  id,
  value,
  onChange,
  autoFocus,
}: {
  field: OtherTexts
  id: string
  value: string
  onChange: (text: string) => void
  autoFocus?: boolean
}) {
  const name = joinText(field.otherLabel, field.otherLabelDv) || MSG.other
  const text = typeof value === 'string' ? value : ''
  return (
    <Input
        id={id}
        aria-label={name}
        placeholder={joinText(field.otherPlaceholder, field.otherPlaceholderDv) || MSG.otherPlaceholder}
        dir={text ? textDirection(text) : textDirection(leadText(field.otherPlaceholder, field.otherPlaceholderDv) || leadText(field.label, field.labelDv))}
        lang={text ? boxLang(text) : 'en'}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        className={CONTROL}
        autoFocus={autoFocus}
      />
  )
}

/** Under the "Other" choice: its help line (always) and its answer box (while chosen). */
export function OtherExtras({
  field,
  base,
  open,
  value,
  onChange,
  autoFocus,
}: {
  field: OtherTexts
  base: string
  open: boolean
  value: string
  onChange: (text: string) => void
  autoFocus?: boolean
}) {
  return (
    <>
      <OtherHelp field={field} id={`${base}-other-help`} />
      {open && <OtherBox field={field} id={`${base}-other-text`} value={value} onChange={onChange} autoFocus={autoFocus} />}
    </>
  )
}
