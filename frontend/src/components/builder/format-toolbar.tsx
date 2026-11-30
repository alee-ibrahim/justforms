/**
 * The small floating toolbar over a form text being edited on the canvas: Bold and Italic (for
 * texts that take inline markup) and the element's text size (for its main text). Composed from
 * official shadcn Popover, Toggle, ToggleGroup, Separator and Tooltip; it never takes focus, so
 * the text keeps its caret and selection (every press is prevented on mouse down).
 *
 * Bold and Italic act on the selection, or on the whole part when nothing is selected. Keys:
 * Ctrl/⌘+B, Ctrl/⌘+I, Ctrl/⌘+Shift+. and Ctrl/⌘+Shift+, (larger / smaller).
 */
import { BoldIcon, ItalicIcon } from 'lucide-react'
import type { ReactNode, SyntheticEvent } from 'react'

import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import { Toggle } from '@/components/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { MOD_KEY } from '@/lib/shortcuts'
import { toggleGroupOn, toggleOn } from '@/lib/toggle'
import type { TextSize } from '@/renderer/util'

import { type SizeControl, TEXT_SIZES } from './text-size'

const keep = (e: SyntheticEvent) => {
  // Keep the caret in the text, and keep the press away from the block under the popover
  // (React bubbles portal events through the canvas).
  e.preventDefault()
  e.stopPropagation()
}

export function FormatToolbar({
  open,
  children,
  bold,
  italic,
  onMark,
  italicDisabled,
  size,
}: {
  open: boolean
  /** The editor the toolbar floats over. */
  children: ReactNode
  /** Toolbar state at the caret; omitted for plain texts (no Bold / Italic). */
  bold?: boolean
  italic?: boolean
  onMark?: (mark: 'b' | 'i') => void
  /** Editing a Dhivehi part: Thaana has no italic. */
  italicDisabled?: boolean
  size?: SizeControl
}) {
  const marks = onMark !== undefined
  return (
    <Popover open={open && (marks || !!size)}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={6}
        role="toolbar"
        aria-label="Text format"
        lang="en"
        dir="ltr"
        className="w-auto flex-row items-center gap-1 p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onMouseDown={keep}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        data-format-toolbar
      >
        {marks && (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Toggle
                  size="sm"
                  tabIndex={-1}
                  aria-label="Bold"
                  pressed={!!bold}
                  onPressedChange={() => onMark('b')}
                  className={toggleOn}
                >
                  <BoldIcon />
                </Toggle>
              </TooltipTrigger>
              <TooltipContent>Bold ({MOD_KEY}+B)</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Toggle
                  size="sm"
                  tabIndex={-1}
                  aria-label="Italic"
                  pressed={!!italic && !italicDisabled}
                  disabled={italicDisabled}
                  onPressedChange={() => onMark('i')}
                  className={toggleOn}
                >
                  <ItalicIcon />
                </Toggle>
              </TooltipTrigger>
              <TooltipContent>{italicDisabled ? 'Dhivehi text has no italic' : `Italic (${MOD_KEY}+I)`}</TooltipContent>
            </Tooltip>
          </>
        )}
        {marks && size && <Separator orientation="vertical" className="mx-0.5 h-5" />}
        {size && (
          <ToggleGroup
            type="single"
            size="sm"
            spacing={0}
            aria-label="Text size"
            value={size.value ?? size.inherited}
            onValueChange={(v) => size.onChange(!v || v === size.inherited ? undefined : (v as TextSize))}
            className={toggleGroupOn}
          >
            {TEXT_SIZES.map((s) => (
              <Tooltip key={s.value}>
                <TooltipTrigger asChild>
                  <ToggleGroupItem value={s.value} tabIndex={-1} aria-label={`${s.label} text`} className="px-2 text-xs">
                    {s.short}
                  </ToggleGroupItem>
                </TooltipTrigger>
                <TooltipContent>
                  {s.label}
                  {s.value === size.inherited ? ' (form default)' : ''}
                </TooltipContent>
              </Tooltip>
            ))}
          </ToggleGroup>
        )}
      </PopoverContent>
    </Popover>
  )
}
