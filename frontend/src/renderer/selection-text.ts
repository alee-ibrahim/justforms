/**
 * The hint for a multiple-choice answer limit ("Select up to 5"), or null without one. Kept out
 * of `messages.ts` so it only loads with the lazy multiple-choice chunk (and the builder). A
 * minimum of 0 or 1 adds nothing a respondent needs to read, so it only shows with a maximum.
 * English system text, for every form.
 */
export function selectionText(min: number | null | undefined, max: number | null | undefined): string | null {
  const lo = min ?? 0
  if (max != null) return lo === max ? `Select ${max}` : lo > 1 ? `Select ${lo} to ${max}` : `Select up to ${max}`
  return lo > 1 ? `Select at least ${lo}` : null
}
