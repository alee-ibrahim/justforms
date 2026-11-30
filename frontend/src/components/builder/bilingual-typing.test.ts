// Leaving a box that edits the two parts of a form text: mixed text splits, all-Dhivehi text
// moves to the Dhivehi part (settlePair, vectors in spec/bilingual/split.json).
import { describe, expect, it } from 'vitest'

import { committed, settle } from './bilingual-typing'
import { optionsFromText } from './tree'

describe('settle', () => {
  it('moves all-Dhivehi text typed into the English box to the Dhivehi box', () => {
    expect(settle('ފުރިހަމަ ނަން', '')).toEqual({ text: '', dv: 'ފުރިހަމަ ނަން' })
    expect(settle('PPY ގެ ބައިވެރިން ކޮބާ؟', '')).toEqual({ text: '', dv: 'PPY ގެ ބައިވެރިން ކޮބާ؟' })
    expect(committed(true, 'ނަން', '')).toEqual({ text: '', dv: 'ނަން' })
  })

  it('splits mixed text and leaves English or a set Dhivehi part alone', () => {
    expect(settle('Yes ޔާހެއް', '')).toEqual({ text: 'Yes', dv: 'ޔާހެއް' })
    expect(settle('Full name', '')).toBeNull()
    expect(settle('ނަން', 'ފުރިހަމަ ނަން')).toBeNull()
    // A box without a Dhivehi part keeps what was typed.
    expect(committed(false, 'ނަން', '')).toEqual({ text: 'ނަން', dv: '' })
  })

  it('pasted option lines: all-Dhivehi lines become Dhivehi-only options, values unchanged', () => {
    const existing = [
      { value: 'yes', label: 'Yes' },
      { value: 'no', label: 'No' },
    ]
    expect(optionsFromText(existing, 'Yes ޔާހެއް\nނޫން\nMaybe')).toEqual([
      { value: 'yes', label: 'Yes', labelDv: 'ޔާހެއް' },
      { value: 'no', label: '', labelDv: 'ނޫން' },
      { value: 'option_3', label: 'Maybe' },
    ])
  })
})
