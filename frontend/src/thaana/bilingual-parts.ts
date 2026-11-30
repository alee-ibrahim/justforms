/**
 * Splitting a one-line text that mixes English and Dhivehi into its two parts. Studio and
 * import code only: the public form never splits text (the parts are data, schemaVersion 3).
 */
import { scriptRuns } from './runs'

/**
 * The two halves of a bilingual one-line text ("Full name: ފުރިހަމަ ނަން"): its English part and
 * its Dhivehi part, each with the punctuation that ends it and the brackets that enclose it, the
 * divider between them ("/", "|", a dash, spaces) dropped. `first` is the script the text starts
 * with. Rendered as one row, English at the left and Dhivehi at the right.
 */
export interface BilingualParts {
  ltr: string
  rtl: string
  first: 'ltr' | 'rtl'
}

// Always a divider between two parts, however short they are.
const STRONG = /[/|]/
// Punctuation that ends the first part's sentence (":", "?", ".", "!", Dhivehi "؟").
const ENDS = /[:?!.؟]/
// Where the gap between the parts is cut: at a divider ("/", "|", a spaced dash or bullet), else
// at its last spaces; the divider and spaces are dropped.
const CUT = /\s*[/|]\s*|\s+[‐-―•·-]+\s+/
const LAST_SPACES = /\s+(?=\S*$)/
// Without spaces: the closers and punctuation that end the first part (Dhivehi "؟", "،", "؛").
const ENDING = /^[)\]}:;,.!?؟،؛…]*/

// Dhivehi suffixes and postpositions written as their own word after an English name
// ("Microsoft Teams އިން ބައްދަލުވުން ބާއްވާނެ"): English followed by one of these is part of a
// Dhivehi sentence, not a label in two languages. Twin of _SUFFIX in direction.py.
const SUFFIX = /^(?:ގެ|އިން|އަށް|ގައި|އާއި|އަކީ|އެއް|ތައް)(?![\u0780-\u07bf])/

/** Words of one script run: runs of letters (marks included). */
function words(text: string): number {
  return text.split(/[^\p{L}\p{M}]+/u).filter(Boolean).length
}

/**
 * Splits a one-line text that is **one English block and one Dhivehi block** (either order) into
 * its two parts, or `null`: multi-line text, text in one script, text with more than two script
 * blocks (an acronym inside a Dhivehi sentence: "ބައިވެރިވުމަށް (PPY) ފޯމު ފުރުއްވާ."), English
 * and Dhivehi with only spaces between them when the Dhivehi starts with a suffix or postposition
 * ("Microsoft Teams އިން ބައްދަލުވުން"; "Yes ޔާހެއް" and "Current Age މިހާރުގެ އުމުރު" are split),
 * and, unless "/" or "|" divides them, a lone capitalised acronym ("PPY ގެ ބައިވެރިން",
 * "ބައިވެރިވުމަށް (PPY)") or a short run tacked onto a long sentence ("Please bring your ކާޑު":
 * the shorter part needs two words or half the longer's). Used to move a mixed text typed or
 * pasted into one box into its two parts (`splitPair`, schema/texts.ts).
 * Twin of `bilingual_parts` (backend/app/schemas/direction.py); vectors `bilingual`.
 */
export function bilingualParts(text: string | null | undefined): BilingualParts | null {
  if (!text || /[\r\n]/.test(text)) return null
  const runs = scriptRuns(text)
  const letters = runs.filter((r) => r.script !== 'neutral')
  if (letters.length !== 2 || letters[0].script === letters[1].script) return null
  const a = runs.indexOf(letters[0])
  const b = runs.indexOf(letters[1])
  const gap = b > a + 1 ? runs[a + 1].text : ''
  const latinFirst = letters[0].script === 'latin'
  const latin = letters[latinFirst ? 0 : 1].text
  const thaana = letters[latinFirst ? 1 : 0].text
  const latinWords = words(latin)
  const thaanaWords = words(thaana)
  const short = Math.min(latinWords, thaanaWords)
  // Only spaces (and figures) between the parts: never English followed by a Dhivehi suffix
  // ("Microsoft Teams އިން ..."); a lone acronym ("PPY ގެ ބައިވެރިން ކޮބާ؟") is caught below.
  if (!/[^\s\d]/.test(gap) && latinFirst && SUFFIX.test(thaana)) return null
  // A short run tacked onto a long sentence stays in it, unless the sentence ends first
  // ("Will you join? ބައިވެރިވެވޭނެތަ؟").
  const tacked = short < 2 && short * 2 < latinWords + thaanaWords - short && !ENDS.test(gap)
  if (!STRONG.test(gap) && ((latinWords === 1 && !/\p{Ll}/u.test(latin)) || tacked)) return null
  // The first part keeps what ends it (":", "?", its closing brackets), the second what opens it.
  const cut = CUT.exec(gap) ?? LAST_SPACES.exec(gap)
  const at = cut ? cut.index : ENDING.exec(gap)![0].length
  const first = (runs.slice(0, a + 1).map((r) => r.text).join('') + gap.slice(0, at)).trim()
  const second = (gap.slice(cut ? at + cut[0].length : at) + runs.slice(b).map((r) => r.text).join('')).trim()
  return latinFirst ? { ltr: first, rtl: second, first: 'ltr' } : { ltr: second, rtl: first, first: 'rtl' }
}
