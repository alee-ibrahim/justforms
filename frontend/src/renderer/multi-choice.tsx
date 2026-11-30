/** Multiple-choice question (PHASE-2-SCREENS 4.5): checkbox cards. A lazy chunk of the renderer. */
import { Checkbox } from '@/components/ui/checkbox'
import type { MultiChoiceField } from '@/schema'

import { useState } from 'react'

import { joinText } from '@/schema/texts'

import { controlId, useRenderer } from './context'

import { ChoiceCard, OptionText, type ControlProps } from './fields'
import OtherText, { OtherExtras } from './other-choice'
import { selectionText } from './selection-text'
import { leaveGroup } from './util'
import { fmt, MSG as SHARED_MSG } from './messages'
import { En } from './msg'

// Strings only this lazy chunk shows stay out of the public form's initial bundle.
const MSG = {
  ...SHARED_MSG,
  maxReached: 'You chose {n}, the most allowed. Clear one to pick another.',
}

export default function MultiChoiceControl({
  field,
  path,
  describedBy,
}: ControlProps & { field: MultiChoiceField }) {
  const ctx = useRenderer()
  const value = ctx.getValue(path)
  const set = (v: unknown) => ctx.setValue(path, v)
  const blur = () => ctx.blur(path)
  const all = Array.isArray(value) ? (value as string[]) : []
  const values = field.options.map((o) => o.value)
  // At most one "Other" answer: the free text that is not an option value. Without an "Other"
  // choice a stray value (a removed option) is not typed text and is dropped on the next change.
  const chosen = all.filter((v) => values.includes(v))
  const otherText = field.allowOther ? all.find((v) => typeof v === 'string' && !values.includes(v)) : undefined
  const [otherOn, setOtherOn] = useState(otherText !== undefined)
  const withOther = (opts: string[], other: string | undefined) => {
    const out = other ? [...opts, other] : opts
    return out.length ? out : undefined
  }
  const max = field.maxSelected ?? null
  const full = max !== null && chosen.length + (otherOn ? 1 : 0) >= max
  const base = controlId(path)
  const hint = selectionText(field.minSelected, max)
  const described = [describedBy, full || hint ? `${base}-limit` : null].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex flex-col gap-2" aria-describedby={described} onBlur={leaveGroup(blur)}>
      {field.options.map((o, i) => {
        const id = i === 0 ? base : `${base}-${i}`
        const checked = chosen.includes(o.value)
        const disabled = full && !checked
        return (
          <ChoiceCard
            key={o.value}
            id={id}
            disabled={disabled}
            control={
              <Checkbox
                id={id}
                checked={checked}
                disabled={disabled}
                onCheckedChange={(on) => {
                  const next = on ? [...chosen, o.value] : chosen.filter((v) => v !== o.value)
                  // Keep the schema's option order.
                  const ordered = field.options.map((x) => x.value).filter((v) => next.includes(v))
                  set(withOther(ordered, otherText))
                }}
              />
            }
          >
            <OptionText field={field} option={o} />
          </ChoiceCard>
        )
      })}
      {field.allowOther && (
        <ChoiceCard
          id={`${base}-other`}
          disabled={full && !otherOn}
          control={
            <Checkbox
              id={`${base}-other`}
              checked={otherOn}
              disabled={full && !otherOn}
              aria-describedby={joinText(field.otherHelp, field.otherHelpDv) ? `${base}-other-help` : undefined}
              onCheckedChange={(on) => {
                setOtherOn(!!on)
                if (!on) set(withOther(chosen, undefined))
              }}
            />
          }
        >
          <OtherText field={field} />
        </ChoiceCard>
      )}
      {field.allowOther && (
        <OtherExtras
          field={field}
          base={base}
          open={otherOn}
          value={otherText ?? ''}
          onChange={(text) => set(withOther(chosen, text || undefined))}
          autoFocus={ctx.mode === 'fill'}
        />
      )}
      {(full || hint) && (
        <p id={`${base}-limit`} className="text-sm text-muted-foreground" aria-live="polite">
          <En>{full ? fmt(MSG.maxReached, { n: max }) : hint}</En>
        </p>
      )}
    </div>
  )
}
