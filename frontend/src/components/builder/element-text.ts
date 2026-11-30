import type { Element } from '@/schema'
import { leadText } from '@/schema/texts'

/** The text an element is read by: its label, title or text (its direction is the block's). */
export function elementText(el: Element): string {
  switch (el.kind) {
    case 'field':
    case 'repeater':
      return leadText(el.label, el.labelDv)
    case 'section':
      return leadText(el.title, el.titleDv) || leadText(el.description, el.descriptionDv)
    case 'content':
      return leadText(el.text, el.textDv)
  }
}
