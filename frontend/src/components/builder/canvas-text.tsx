/**
 * Canvas pieces that edit form text in place (docs/ux/INLINE-EDIT-AND-LOGO-SCREENS.md §1):
 * placeholders inside the answer box, choice options, the Back / Next / Submit buttons and the
 * message after submitting. Composed from official shadcn components; the answer controls stay
 * the renderer's own, inert.
 */
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVerticalIcon, PlusIcon, XIcon } from 'lucide-react'
import { type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FieldContent, FieldLabel, Field as UiField, FieldTitle } from '@/components/ui/field'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useRenderer } from '@/renderer/context'
import { FieldControl } from '@/renderer/fields'
import { idPresetOf } from '@/renderer/id-presets'
import { ltrRun, MSG } from '@/renderer/messages'
import type { FieldElement, Form, Option } from '@/schema'
import { textDirection, type TextDirection } from '@/schema/direction'
import { withDv } from '@/schema/text-parts'
import { joinText, leadText } from '@/schema/texts'
import { placement } from '@/renderer/util'
import { Markdown } from '@/renderer/markdown'

import { focusInlineText, insertOption, moveOption, removeOption, renameOption, setAllowOther, setElementText, setSettingsText, textKey } from './inline-edit'
import { type EditControls, InlineText } from './inline-text'
import { useActivate, useBuilder, useStore } from './store'
import { updateElement } from './tree'


/** An English run inside form content (default button texts and the like). */
function En({ children }: { children: ReactNode }) {
  return (
    <bdi lang="en" dir="ltr">
      {children}
    </bdi>
  )
}

// -- placeholders ------------------------------------------------------------------------------


/** The answer box with its placeholder edited in place ("Add placeholder text…" when selected). */
export function PlaceholderControl({ field, active }: { field: FieldElement; active: boolean }) {
  const store = useStore()
  const { dir } = useRenderer()
  const activate = useActivate({ type: 'element', id: field.id })
  const value = ('placeholder' in field ? field.placeholder : undefined) ?? ''
  const dv = ('placeholderDv' in field ? field.placeholderDv : undefined) ?? ''
  // An ID number shows its preset's placeholder (A123456) until the owner writes their own.
  const preset = idPresetOf(field)
  const shown = {
    ...field,
    placeholder: joinText(value, dv) || preset?.placeholder || (active ? ltrRun('Add placeholder text…') : undefined),
    placeholderDv: undefined,
  } as FieldElement
  const latin = field.type === 'email' || field.type === 'phone' || field.type === 'number' || !!preset
  return (
    <InlineText
      editKey={textKey.element(field.id, 'placeholder')}
      value={value}
      dv={latin ? undefined : dv}
      name="placeholder"
      dir={latin ? 'ltr' : textDirection(leadText(field.label, field.labelDv), dir)}
      variant="box"
      block
      multiline={field.type === 'long_text'}
      active={active}
      activate={activate}
      placeholder="Placeholder text"
      frame={
        <div inert aria-hidden className="pointer-events-none">
          <FieldControl field={shown} path={{ id: field.id }} invalid={false} />
        </div>
      }
      onCommit={(text, dv) => store.edit((f) => setPlaceholder(f, field.id, text, dv))}
    />
  )
}

function setPlaceholder(form: Form, id: string, text: string, dv: string): Form {
  return updateElement(form, id, (el) => {
    const out = withDv({ ...el }, 'placeholder', dv) as Record<string, unknown>
    if (text.trim()) out.placeholder = text
    else delete out.placeholder
    return out as unknown as typeof el
  })
}

// -- options -----------------------------------------------------------------------------------

type ChoiceField = Extract<FieldElement, { type: 'single_choice' | 'multi_choice' }>

/** The radio or checkbox the respondent will see, inert (it is only a picture here). */
function Mark({ multi }: { multi: boolean }) {
  return (
    <div inert aria-hidden className="pointer-events-none flex">
      {multi ? (
        <Checkbox tabIndex={-1} />
      ) : (
        <RadioGroup tabIndex={-1}>
          <RadioGroupItem value="x" tabIndex={-1} />
        </RadioGroup>
      )}
    </div>
  )
}

/** One row looking like the renderer's choice card, with the label edited in place. */
function OptionRow({
  field,
  option,
  index,
  active,
  compact,
}: {
  field: ChoiceField
  option: Option
  index: number
  active: boolean
  compact: boolean
}) {
  const store = useStore()
  const { dir, form } = useRenderer()
  const activate = useActivate({ type: 'element', id: field.id })
  const { setNodeRef, setActivatorNodeRef, transform, transition, isDragging, attributes, listeners } = useSortable({
    id: option.value,
  })
  const options = field.options
  const key = textKey.option(field.id, option.value)

  const move = (delta: number) => {
    store.edit((f) => moveOption(f, field.id, option.value, delta))
  }
  const onEditKey = (e: KeyboardEvent<HTMLElement>, c: EditControls) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      c.finish(true)
      flushSync(() => store.setEditing(textKey.newOption(field.id, index)))
      return true
    }
    if (e.key === 'Backspace' && c.draft === '' && options.length > 1) {
      e.preventDefault()
      const prev = options[index - 1] ?? options[index + 1]
      c.finish(false)
      store.edit((f) => removeOption(f, field.id, option.value))
      flushSync(() => store.setEditing(textKey.option(field.id, prev.value)))
      return true
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      c.finish(true)
      move(e.key === 'ArrowUp' ? -1 : 1)
      flushSync(() => store.setEditing(key))
      return true
    }
    return false
  }
  const onIdleKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      e.stopPropagation()
      move(e.key === 'ArrowUp' ? -1 : 1)
      focusInlineText(key)
      return true
    }
    return false
  }

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('relative flex items-center gap-1', isDragging && 'z-10 opacity-80')}
    >
      {active && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              ref={setActivatorNodeRef}
              variant="ghost"
              size="icon-sm"
              lang="en"
              // With a mouse, the grip and the remove button sit in the margins, so a selected
              // option keeps the published width.
              className="shrink-0 cursor-grab touch-none text-muted-foreground pointer-fine:absolute pointer-fine:-start-9"
              aria-label={`Reorder option ${index + 1}`}
              {...attributes}
              {...listeners}
              onClick={(e) => e.stopPropagation()}
            >
              <GripVerticalIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Drag to reorder, or press Alt+↑ / Alt+↓</TooltipContent>
        </Tooltip>
      )}
      <OptionFrame compact={compact} mark={<Mark multi={field.type === 'multi_choice'} />}>
        <InlineText
          editKey={key}
          value={option.label}
          dv={option.labelDv ?? ''}
          split={placement(leadText(field.label, field.labelDv), field.align, form.settings.align).align === 'auto'}
          name={`option ${index + 1}`}
          dir={textDirection(leadText(field.label, field.labelDv), dir)}
          active={active}
          activate={activate}
          empty={`Option ${index + 1}`}
          placeholder={`Option ${index + 1}`}
          className="w-full"
          block
          rich
          onEditKey={onEditKey}
          onIdleKey={onIdleKey}
          onCommit={(text, dv) => store.edit((f) => renameOption(f, field.id, option.value, text, dv))}
        />
      </OptionFrame>
      {active && (
        <RemoveButton
          label={`Remove option ${index + 1}`}
          className="pointer-fine:absolute pointer-fine:-end-9"
          disabled={options.length < 2}
          disabledReason="A question needs at least one option"
          onClick={() => store.edit((f) => removeOption(f, field.id, option.value))}
        />
      )}
    </div>
  )
}

function OptionFrame({ compact, mark, children }: { compact: boolean; mark: ReactNode; children: ReactNode }) {
  if (compact)
    return (
      <div className="flex min-h-11 min-w-0 flex-1 items-center gap-3 px-1 text-base">
        <span aria-hidden className="text-muted-foreground">
          •
        </span>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    )
  return (
    <FieldLabel className="min-w-0 flex-1">
      <UiField orientation="horizontal" className="items-center gap-3">
        {mark}
        <FieldContent>
          <FieldTitle className="w-full text-base font-normal">{children}</FieldTitle>
        </FieldContent>
      </UiField>
    </FieldLabel>
  )
}

function RemoveButton({
  label,
  disabled,
  disabledReason,
  onClick,
  className,
}: {
  label: string
  className?: string
  disabled?: boolean
  disabledReason?: string
  onClick: () => void
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn('inline-flex', className)} tabIndex={disabled ? 0 : undefined} lang="en">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation()
              onClick()
            }}
          >
            <XIcon />
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>{disabled ? disabledReason : label}</TooltipContent>
    </Tooltip>
  )
}

/** A new option typed after position `after`; committing it adds it (one undo step). */
function NewOptionRow({ field, after, compact }: { field: ChoiceField; after: number; compact: boolean }) {
  const store = useStore()
  const { dir } = useRenderer()
  const position = after + 2
  // Spacers where the other rows have their grip and remove buttons, so the cards line up.
  const spacer = <span aria-hidden className="w-8 shrink-0 pointer-coarse:w-11 pointer-fine:hidden" />
  return (
    <div className="flex items-center gap-1">
      {spacer}
      <OptionFrame compact={compact} mark={<Mark multi={field.type === 'multi_choice'} />}>
        <InlineText
          editKey={textKey.newOption(field.id, after)}
          value=""
          dv=""
          name={`new option ${position}`}
          dir={textDirection(leadText(field.label, field.labelDv), dir)}
          placeholder={`Option ${position}`}
          className="w-full"
          block
          rich
          onEditKey={(e, c) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (!c.draft.trim()) {
                c.finish(false, false)
                return true
              }
              c.finish(true)
              flushSync(() => store.setEditing(textKey.newOption(field.id, after + 1)))
              return true
            }
            if (e.key === 'Backspace' && c.draft === '') {
              e.preventDefault()
              c.finish(false)
              const prev = field.options[after]
              if (prev) flushSync(() => store.setEditing(textKey.option(field.id, prev.value)))
              return true
            }
            return false
          }}
          onCommit={(text, dv) => {
            if (text.trim() || dv.trim()) store.edit((f) => insertOption(f, field.id, after, text, dv).form)
          }}
        />
      </OptionFrame>
      {spacer}
    </div>
  )
}

export function OptionList({ field, active }: { field: ChoiceField; active: boolean }) {
  const store = useStore()
  const { dir, form } = useRenderer()
  const activate = useActivate({ type: 'element', id: field.id })
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const editing = useBuilder((st) => st.editing)
  const dropdown = field.type === 'single_choice' && field.display === 'dropdown'
  const options = field.options
  const prefix = `opt-new:${field.id}:`
  const newAfter = editing?.startsWith(prefix) ? Number(editing.slice(prefix.length)) : null

  const rows = options.map((o, i) => (
    <div key={o.value} className="contents">
      <OptionRow field={field} option={o} index={i} active={active} compact={dropdown} />
      {newAfter === i && <NewOptionRow field={field} after={i} compact={dropdown} />}
    </div>
  ))
  if (dropdown && !active)
    // Idle: exactly the live dropdown; its options are edited once the question is selected.
    return (
      <div inert aria-hidden className="pointer-events-none">
        <FieldControl field={field} path={{ id: field.id }} invalid={false} />
      </div>
    )
  return (
    <div className="flex flex-col gap-2">
      {dropdown && (
        <>
          <div inert aria-hidden className="pointer-events-none">
            <FieldControl field={field} path={{ id: field.id }} invalid={false} />
          </div>
          <p className="text-sm text-muted-foreground" lang="en" dir="ltr">
            Options in the list
          </p>
        </>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active: a, over }) => {
          if (!over || a.id === over.id) return
          const from = options.findIndex((o) => o.value === a.id)
          const to = options.findIndex((o) => o.value === over.id)
          store.edit((f) => moveOption(f, field.id, String(a.id), to - from))
        }}
      >
        <SortableContext items={options.map((o) => o.value)} strategy={verticalListSortingStrategy}>
          {rows}
        </SortableContext>
      </DndContext>
      {newAfter === -1 && <NewOptionRow field={field} after={-1} compact={dropdown} />}
      {field.allowOther && (
        <div className="relative flex items-center gap-1">
          {active && <span aria-hidden className="w-8 shrink-0 pointer-coarse:w-11 pointer-fine:hidden" />}
          <OptionFrame compact={dropdown} mark={<Mark multi={field.type === 'multi_choice'} />}>
            <InlineText
              editKey={textKey.element(field.id, 'otherLabel')}
              value={field.otherLabel ?? ''}
              dv={field.otherLabelDv ?? ''}
              split={placement(leadText(field.label, field.labelDv), field.align, form.settings.align).align === 'auto'}
              name="“Other” label"
              dir={textDirection(leadText(field.label, field.labelDv), dir)}
              active={active}
              activate={activate}
              empty={<En>{MSG.other}</En>}
              placeholder={MSG.other}
              className="w-full"
              block
              rich
              onCommit={(text, dv) => store.edit((f) => setElementText(f, field.id, 'otherLabel', text, dv).form)}
            />
          </OptionFrame>
          {active && <RemoveButton label="Remove “Other”" className="pointer-fine:absolute pointer-fine:-end-9" onClick={() => store.edit((f) => setAllowOther(f, field.id, false))} />}
        </div>
      )}
      {field.allowOther && joinText(field.otherHelp, field.otherHelpDv) && (
        <div className={cn('text-base text-muted-foreground', active && 'pointer-coarse:ps-12')}>
          <Markdown
            text={field.otherHelp ?? ''}
            dv={field.otherHelpDv}
            align={placement(leadText(field.otherHelp, field.otherHelpDv), field.align, form.settings.align).align}
            measure
          />
        </div>
      )}
      {active && (
        <div className="flex flex-wrap gap-1" lang="en" dir="ltr">
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation()
              flushSync(() => store.setEditing(textKey.newOption(field.id, options.length - 1)))
            }}
          >
            <PlusIcon />
            Add option
          </Button>
          {!field.allowOther && (
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation()
                store.edit((f) => setAllowOther(f, field.id, true))
              }}
            >
              <PlusIcon />
              Add “Other”
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// -- buttons and the message after submitting ---------------------------------------------------

/** Back / Next / Submit at the bottom of the sheet, as on the live page, with their text edited
 * in place (form settings). */
export function NavPreview({ form, pageIndex, dir }: { form: Form; pageIndex: number; dir: TextDirection }) {
  const store = useStore()
  const activate = useActivate({ type: 'form' })
  const last = pageIndex === form.pages.length - 1
  const s = form.settings
  const button = (part: 'backLabel' | 'nextLabel' | 'submitLabel', fallback: string, name: string) => (
    <InlineText
      editKey={textKey.settings(part)}
      value={s[part] ?? ''}
      dv={s[`${part}Dv`] ?? ''}
      split
      name={name}
      dir={dir}
      activate={activate}
      empty={<En>{fallback}</En>}
      placeholder={fallback}
      inputClassName="min-w-24 text-center placeholder:text-current placeholder:opacity-70"
      onCommit={(text, dv) => store.edit((f) => setSettingsText(f, part, text, dv))}
    />
  )
  return (
    <div className="flex items-center gap-3 border-t pt-6" onClick={(e) => {
        e.stopPropagation()
        store.select({ type: 'form' }, { inspect: true })
      }}>
      {pageIndex > 0 && (
        <Button asChild variant="outline" className="h-12 px-4 text-base">
          <div>{button('backLabel', MSG.back, 'Back button text')}</div>
        </Button>
      )}
      <Button asChild className="ms-auto h-12 px-5 text-base">
        <div>{last ? button('submitLabel', MSG.submit, 'Submit button text') : button('nextLabel', MSG.next, 'Next button text')}</div>
      </Button>
    </div>
  )
}

export function SuccessPreview({ form, dir }: { form: Form; dir: TextDirection }) {
  const store = useStore()
  const message = form.settings.successMessage ?? ''
  const messageDv = form.settings.successMessageDv ?? ''
  const place = placement(leadText(message, messageDv), null, form.settings.align, dir)
  const activate = useActivate({ type: 'form' })
  return (
    <div
      className="flex flex-col gap-2 rounded-md border border-dashed p-4"
      onClick={(e) => {
        e.stopPropagation()
        store.select({ type: 'form' }, { inspect: true })
      }}
    >
      <p className="text-sm text-muted-foreground" lang="en" dir="ltr">
        Shown after submitting
      </p>
      <div className="text-2xl font-bold" dir={place.dir} lang={place.lang} style={place.text}>
        <InlineText
          editKey={textKey.settings('successMessage')}
          value={message}
          dv={messageDv}
          name="message after submitting"
          dir={dir}
          multiline
          activate={activate}
          empty={<En>{MSG.successDefault}</En>}
          placeholder={MSG.successDefault}
          onCommit={(text, dv) => store.edit((f) => setSettingsText(f, 'successMessage', text, dv))}
        />
      </div>
    </div>
  )
}
