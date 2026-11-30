/**
 * Text sizes of an element's main text (docs/DESIGN.md §16.6), shared by the inspector's
 * `TextSizeField` and the canvas's `FormatToolbar`.
 */
import type { TextSize } from '@/renderer/util'

export const TEXT_SIZES: { value: TextSize; label: string; short: string }[] = [
  { value: 'sm', label: 'Small', short: 'S' },
  { value: 'md', label: 'Normal', short: 'M' },
  { value: 'lg', label: 'Large', short: 'L' },
  { value: 'xl', label: 'Extra large', short: 'XL' },
]

export function sizeLabel(value: TextSize): string {
  return TEXT_SIZES.find((s) => s.value === value)?.label ?? value
}

/** The size an element's main text has, and how to change it. */
export interface SizeControl {
  value: TextSize | null | undefined
  /** The form default an unset size follows. */
  inherited: TextSize
  onChange: (value: TextSize | undefined) => void
}

/** One step larger or smaller, from the size shown now (the form default is stored as unset). */
export function stepSize(size: SizeControl, delta: 1 | -1): TextSize | undefined {
  const order = TEXT_SIZES.map((s) => s.value)
  const now = order.indexOf(size.value ?? size.inherited)
  const next = order[Math.max(0, Math.min(order.length - 1, now + delta))]
  return next === size.inherited ? undefined : next
}
