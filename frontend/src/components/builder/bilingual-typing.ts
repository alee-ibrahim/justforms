/** Typing helpers for boxes that edit the two parts of a form text (inspector and canvas). */
import type { KeyboardEvent } from 'react'

import { splitPair } from '@/schema/text-parts'

/** One-line boxes take no line breaks: pasted breaks become spaces. */
export function oneLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, ' ')
}

/** Enter does nothing in a one-line box (the canvas editors commit on it themselves). */
export function blockEnter(e: KeyboardEvent<HTMLTextAreaElement>) {
  if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault()
}

/** Both parts after leaving a box: a mixed primary text ("Yes ޔާހެއް") moves into its parts while
 * the Dhivehi part is empty; `null` when nothing moves. */
export function settle(text: string, dv: string): { text: string; dv: string } | null {
  if (dv.trim()) return null
  return splitPair(text)
}

/** What a commit saves: both parts, settled for a text that has a Dhivehi part. */
export function committed(pair: boolean, text: string, dv: string): { text: string; dv: string } {
  return pair ? (settle(text, dv) ?? { text, dv }) : { text, dv: '' }
}
