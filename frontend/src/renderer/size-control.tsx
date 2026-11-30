/**
 * The respondent's own form size (docs/DESIGN.md §16.6): three buttons, "A" at a small, medium
 * and large size, at the end of the form header. It overrides `settings.size` for this person
 * only, live; the public form remembers it on the device. A lazy chunk, so the public form's
 * first load doesn't pay for it. English chrome: always laid out left to right, at a fixed
 * size (it doesn't grow or shrink with the form it sizes).
 */
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { cn } from '@/lib/utils'

import type { FormSize } from './util'

const SIZES: { value: FormSize; label: string; glyph: string }[] = [
  { value: 'sm', label: 'Small', glyph: 'text-[0.75rem]' },
  { value: 'md', label: 'Medium', glyph: 'text-[0.9375rem]' },
  { value: 'lg', label: 'Large', glyph: 'text-[1.1875rem]' },
]

export function SizeControl({ value, onChange }: { value: FormSize; onChange: (size: FormSize) => void }) {
  return (
    <ButtonGroup aria-label="Text size" dir="ltr" lang="en" className="[--spacing:0.25rem]">
      {SIZES.map((s) => {
        const on = value === s.value
        return (
          <Button
            key={s.value}
            type="button"
            variant={on ? 'secondary' : 'ghost'}
            size="icon"
            aria-pressed={on}
            aria-label={s.label}
            title={`${s.label} text`}
            onClick={() => onChange(s.value)}
            className={cn('font-semibold leading-none text-muted-foreground aria-pressed:text-foreground', s.glyph)}
          >
            A
          </Button>
        )
      })}
    </ButtonGroup>
  )
}
