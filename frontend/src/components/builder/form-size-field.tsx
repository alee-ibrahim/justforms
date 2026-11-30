/**
 * Size of the whole filled-in form (`settings.size`; docs/DESIGN.md §16.6): Small, Medium or
 * Large. It scales every text, the answer boxes, choice cards and spacing together; the canvas
 * shows it live. Medium is stored as unset.
 */
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { toggleGroupOn } from '@/lib/toggle'
import type { FormSize } from '@/renderer/util'

const SIZES: { value: FormSize; label: string }[] = [
  { value: 'sm', label: 'Small' },
  { value: 'md', label: 'Medium' },
  { value: 'lg', label: 'Large' },
]

export function FormSizeField({ value, onChange }: { value: FormSize | null | undefined; onChange: (value: FormSize | undefined) => void }) {
  return (
    <Field>
      <FieldLabel id="form-scale-label">Size</FieldLabel>
      <ToggleGroup
        type="single"
        variant="outline"
        aria-labelledby="form-scale-label"
        value={value ?? 'md'}
        onValueChange={(v) => v && onChange(v === 'md' ? undefined : (v as FormSize))}
        className={toggleGroupOn}
      >
        {SIZES.map((s) => (
          <ToggleGroupItem key={s.value} value={s.value} className="px-3">
            {s.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <FieldDescription>Scales the whole form: text, answer boxes and spacing.</FieldDescription>
    </Field>
  )
}
