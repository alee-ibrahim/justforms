import type { Element } from '@/schema'

/** The text an element is read by: its label, title or text (its direction is the block's). */
export function elementText(el: Element): string {
  switch (el.kind) {
    case 'field':
    case 'repeater':
      return el.label ?? ''
    case 'section':
      return el.title || el.description || ''
    case 'content':
      return el.text ?? ''
  }
}
