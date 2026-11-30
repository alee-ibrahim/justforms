/** Rating question (PHASE-2-SCREENS 4.5): a ToggleGroup of numbers. A lazy chunk of the renderer. */
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

import { controlId, useRenderer } from './context'
import type { ControlProps } from './fields'
import { fmt, MSG as SHARED_MSG } from './messages'

// Strings only this lazy chunk shows stay out of the public form's initial bundle.
const MSG = {
  ...SHARED_MSG,
  ratingItem: '{n} of {max}',
}

export default function RatingControl({ field, path, describedBy, labelledBy }: ControlProps) {
  const ctx = useRenderer()
  const value = ctx.getValue(path)
  const set = (v: unknown) => ctx.setValue(path, v)
  const max = field.type === 'rating' ? (field.max ?? 5) : 5
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={typeof value === 'number' ? String(value) : ''}
      onValueChange={(v) => set(v ? Number(v) : undefined)}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className="flex-wrap"
      dir="ltr"
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <ToggleGroupItem
          key={n}
          value={String(n)}
          id={n === 1 ? controlId(path) : undefined}
          aria-label={fmt(MSG.ratingItem, { n, max })}
          className="h-[var(--df-control-h)] min-w-[var(--df-control-h)] text-base tabular-nums data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
        >
          {n}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
