/**
 * Size of an element's main text (its label, title, heading or paragraph text; docs/DESIGN.md
 * §16.6): Small, Normal, Large or Extra large, steps of the form's own type scale. An element
 * left unset follows the form default (`settings.textSize`), so its toggle can be cleared
 * (press the selected item again). The canvas toolbar sets the same value.
 */
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { toggleGroupOn } from '@/lib/toggle'
import type { TextSize } from '@/renderer/util'

import { sizeLabel, TEXT_SIZES } from './text-size'

export function TextSizeField({
  id,
  label = 'Text size',
  value,
  inherited,
  onChange,
}: {
  id: string
  label?: string
  value: TextSize | null | undefined
  /** What an unset value follows (the form default); omit for the form default itself. */
  inherited?: TextSize
  onChange: (value: TextSize | undefined) => void
}) {
  const unset = value === undefined || value === null
  const hint =
    inherited !== undefined
      ? unset
        ? `Follows the form default (${sizeLabel(inherited)}).`
        : 'Press the selected size again to follow the form default.'
      : 'Size of question labels, titles and text blocks. Each one can change it.'
  return (
    <Field>
      <FieldLabel id={`${id}-label`}>{label}</FieldLabel>
      <ToggleGroup
        type="single"
        variant="outline"
        aria-labelledby={`${id}-label`}
        value={value ?? (inherited === undefined ? 'md' : '')}
        onValueChange={(v) => {
          if (v) onChange(v as TextSize)
          else if (inherited !== undefined) onChange(undefined)
        }}
        className={toggleGroupOn}
      >
        {TEXT_SIZES.map((s) => (
          <ToggleGroupItem key={s.value} value={s.value} aria-label={s.label} title={s.label} className="px-3">
            {s.short}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <FieldDescription>{hint}</FieldDescription>
    </Field>
  )
}
