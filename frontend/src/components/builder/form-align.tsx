/**
 * Form default alignment in the form settings, with a count of the items that override it and
 * an "Apply to all questions" action: one alignment for the whole form, clearing every
 * element/page override in one undo step (title alignment stays its own setting).
 */
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FieldDescription } from '@/components/ui/field'
import type { Form } from '@/schema'
import { ALIGN_OPTIONS } from '@/schema/align'
import type { TextAlign } from '@/schema/direction'

import { AlignField } from './align-field'
import { alignOverrides, applyAlignToAll, overridesText } from './align-all'
import { useStore } from './store'

const labelOf = (value: TextAlign) => ALIGN_OPTIONS.find((o) => o.value === value)?.label ?? value

export function FormAlign({ form }: { form: Form }) {
  const store = useStore()
  const current: TextAlign = form.settings.align ?? 'auto'
  const overrides = alignOverrides(form)
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState<TextAlign>(current)

  const openDialog = () => {
    setChoice(current)
    setOpen(true)
  }
  const setDefault = (align: TextAlign | undefined) =>
    store.edit((f) => {
      const { align: _, ...settings } = f.settings
      return { ...f, settings: !align || align === 'auto' ? settings : { ...settings, align } }
    })

  const n = overrides.total
  const cleared = n
    ? `This clears ${n} ${n === 1 ? 'override' : 'overrides'} (${overridesText(overrides)}).`
    : 'Nothing overrides the form default now.'

  return (
    <>
      <AlignField id="form-align" label="Text alignment" value={current} onChange={setDefault} />
      <div className="-mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        {n > 0 && (
          <FieldDescription>
            {overridesText(overrides)} {n === 1 ? 'uses its' : 'use their'} own alignment ·{' '}
            <Button variant="link" size="sm" className="h-auto p-0" onClick={openDialog}>
              Reset
            </Button>
          </FieldDescription>
        )}
        <Button variant="outline" size="sm" onClick={openDialog}>
          Apply to all questions…
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apply alignment to all questions</DialogTitle>
            <DialogDescription>
              Every question, text block, section and page will follow {labelOf(choice)}. {cleared} The title
              alignment is kept.
            </DialogDescription>
          </DialogHeader>
          <AlignField
            id="form-align-all"
            label="Alignment"
            value={choice}
            onChange={(v) => v && setChoice(v)}
            description="Auto puts Dhivehi text on the right and English on the left."
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button onClick={() => store.edit((f) => applyAlignToAll(f, choice))}>Apply to all</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
