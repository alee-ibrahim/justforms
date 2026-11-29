import type { RepeaterElement } from '@/schema'

/**
 * Row title from the builder's English add button text ("Add dependent" -> "Dependent 2"), or
 * null when there is none to derive from (the caller shows the system "Entry 2").
 */
export function rowTitle(el: RepeaterElement, n: number): string | null {
  const add = el.addLabel?.trim()
  if (add) {
    const noun = add.replace(/^add (an? |another )?/i, '')
    if (noun && noun !== add) return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} ${n}`
  }
  return null
}
