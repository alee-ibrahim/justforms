/**
 * DOM helpers behind the canvas's in-place text editors (`InlineText`). Each part of a form text
 * is edited in a `contenteditable` element that shows the text exactly as the form does: bold
 * and italic runs as `<strong>` / `<em>`, line breaks as `<br>`. The DOM is read back as runs and
 * stored as inline markup (`**bold**`, `*italic*`, `@/schema/markup`); nothing else the browser
 * might insert (pasted HTML, `<div>` on Enter, underline) survives a read.
 *
 * Positions are character offsets into the part's plain text (a `<br>` counts as one "\n"), so a
 * selection survives re-rendering the runs after Bold / Italic.
 */
import { type InlineRun, parseInline, toInline } from '@/schema/markup'

const BOLD = new Set(['B', 'STRONG'])
const ITALIC = new Set(['I', 'EM'])
const BLOCK = new Set(['DIV', 'P', 'LI'])

/** The trailing `<br>` a browser keeps so an empty last line can hold the caret. */
function isTrailingBreak(root: Node, node: Node): boolean {
  return node.nodeName === 'BR' && node === root.lastChild
}

/** The editor's content as runs (bold wins over italic: markup has no nesting). */
export function readRuns(root: HTMLElement): InlineRun[] {
  const out: InlineRun[] = []
  const walk = (node: Node, b: boolean, i: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node as Text).data.replace(/ /g, ' ').replace(/[​﻿]/g, '')
      if (text) out.push(b ? { text, b: true } : i ? { text, i: true } : { text })
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement
    if (el.dataset.ghost !== undefined) return
    if (el.nodeName === 'BR') {
      if (!isTrailingBreak(root, el)) out.push({ text: '\n' })
      return
    }
    // A block a browser inserted (Enter in some browsers, pasted markup) starts a new line.
    if (BLOCK.has(el.nodeName) && out.length > 0 && out[out.length - 1].text !== '\n') out.push({ text: '\n' })
    const weight = el.style.fontWeight
    const nb = b || BOLD.has(el.nodeName) || weight === 'bold' || Number(weight) >= 700
    const ni = (i || ITALIC.has(el.nodeName) || el.style.fontStyle === 'italic') && !nb
    el.childNodes.forEach((c) => walk(c, nb, ni))
  }
  root.childNodes.forEach((c) => walk(c, false, false))
  return out
}

/** The editor's content as stored text: markup for a rich text, else plain. */
export function readText(root: HTMLElement, rich: boolean, multiline: boolean): string {
  const runs = readRuns(root)
  const text = rich ? toInline(runs) : runs.map((r) => r.text).join('')
  return multiline ? text : text.replace(/\s*\n+\s*/g, ' ')
}

/** Neighbouring runs with the same marks as one run (one `<strong>` for a bolded phrase). */
function mergeRuns(runs: InlineRun[]): InlineRun[] {
  const out: InlineRun[] = []
  for (const run of runs) {
    const last = out[out.length - 1]
    if (last && !!last.b === !!run.b && !!last.i === !!run.i) last.text += run.text
    else if (run.text) out.push({ ...run })
  }
  return out
}

/** Replace the editor's content with `runs`. */
export function renderRuns(root: HTMLElement, runs: InlineRun[]): void {
  const doc = root.ownerDocument
  const frag = doc.createDocumentFragment()
  for (const run of mergeRuns(runs)) {
    run.text.split('\n').forEach((line, n) => {
      if (n > 0) frag.appendChild(doc.createElement('br'))
      if (!line) return
      const text = doc.createTextNode(line)
      if (!run.b && !run.i) return void frag.appendChild(text)
      const mark = doc.createElement(run.b ? 'strong' : 'em')
      mark.appendChild(text)
      frag.appendChild(mark)
    })
  }
  // A text ending in a line break needs one more <br> for the caret to sit on the empty line.
  if (frag.lastChild?.nodeName === 'BR') frag.appendChild(doc.createElement('br'))
  root.replaceChildren(frag)
}

/** Show `text` (markup for a rich text) in the editor. */
export function renderText(root: HTMLElement, text: string, rich: boolean): void {
  renderRuns(root, rich ? parseInline(text) : text ? [{ text }] : [])
}

function nodeLength(root: Node, node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) return (node as Text).data.length
  if (node.nodeName === 'BR') return isTrailingBreak(root, node) ? 0 : 1
  let n = 0
  node.childNodes.forEach((c) => (n += nodeLength(root, c)))
  return n
}

/** Character offset of a DOM point inside `root`, or null when the point is outside it. */
export function pointToOffset(root: HTMLElement, node: Node, offset: number): number | null {
  if (!root.contains(node)) return null
  let at = 0
  let found: number | null = null
  const walk = (n: Node): boolean => {
    if (n === node) {
      if (n.nodeType === Node.TEXT_NODE) found = at + Math.min(offset, (n as Text).data.length)
      else {
        let inner = at
        for (let k = 0; k < offset && k < n.childNodes.length; k++) inner += nodeLength(root, n.childNodes[k])
        found = inner
      }
      return true
    }
    if (n.nodeType === Node.TEXT_NODE || n.nodeName === 'BR') {
      at += nodeLength(root, n)
      return false
    }
    for (const c of Array.from(n.childNodes)) if (walk(c)) return true
    return false
  }
  walk(root)
  return found
}

/** The DOM point at character `offset` inside `root` (clamped to its end). */
export function offsetToPoint(root: HTMLElement, offset: number): { node: Node; offset: number } {
  let left = offset
  let result: { node: Node; offset: number } | null = null
  const walk = (n: Node): boolean => {
    if (n.nodeType === Node.TEXT_NODE) {
      const len = (n as Text).data.length
      if (left <= len) {
        result = { node: n, offset: left }
        return true
      }
      left -= len
      return false
    }
    if (n.nodeName === 'BR') {
      if (isTrailingBreak(root, n)) return false
      if (left === 0) {
        const parent = n.parentNode!
        result = { node: parent, offset: Array.prototype.indexOf.call(parent.childNodes, n) }
        return true
      }
      left -= 1
      if (left === 0) {
        const parent = n.parentNode!
        result = { node: parent, offset: Array.prototype.indexOf.call(parent.childNodes, n) + 1 }
        return true
      }
      return false
    }
    for (const c of Array.from(n.childNodes)) if (walk(c)) return true
    return false
  }
  walk(root)
  return result ?? { node: root, offset: root.childNodes.length }
}

/** The selection inside `root` as character offsets `[start, end]`, or null. */
export function selectionOffsets(root: HTMLElement): [number, number] | null {
  const sel = root.ownerDocument.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  const a = pointToOffset(root, range.startContainer, range.startOffset)
  const b = pointToOffset(root, range.endContainer, range.endOffset)
  if (a === null || b === null) return null
  return a <= b ? [a, b] : [b, a]
}

/** Select characters `start` to `end` inside `root`. */
export function selectOffsets(root: HTMLElement, start: number, end = start): void {
  const sel = root.ownerDocument.getSelection()
  if (!sel) return
  const a = offsetToPoint(root, start)
  const b = offsetToPoint(root, end)
  const range = root.ownerDocument.createRange()
  range.setStart(a.node, a.offset)
  range.setEnd(b.node, b.offset)
  sel.removeAllRanges()
  sel.addRange(range)
}

/** Put the caret at the end of `root`. */
export function caretToEnd(root: HTMLElement): void {
  selectOffsets(root, nodeLength(root, root))
}

/** Total plain-text length of the editor's content. */
export function textLength(root: HTMLElement): number {
  return nodeLength(root, root)
}

/**
 * Toggle `mark` (bold or italic) over characters `start` to `end`: on everywhere unless every
 * character there already has it. Bold and italic exclude each other (markup has no nesting).
 * Line breaks are never marked.
 */
export function toggleMark(runs: InlineRun[], start: number, end: number, mark: 'b' | 'i'): InlineRun[] {
  const pieces: { run: InlineRun; inside: boolean }[] = []
  let at = 0
  for (const run of runs) {
    const a = at
    const z = at + run.text.length
    at = z
    const cuts = [a, Math.min(Math.max(start, a), z), Math.min(Math.max(end, a), z), z]
    for (let k = 0; k < 3; k++) {
      const text = run.text.slice(cuts[k] - a, cuts[k + 1] - a)
      if (text) pieces.push({ run: { ...run, text }, inside: k === 1 })
    }
  }
  const marked = pieces.filter((p) => p.inside && p.run.text !== '\n' && p.run.text.trim())
  if (marked.length === 0) return runs
  const on = !marked.every((p) => p.run[mark])
  return pieces.map(({ run, inside }) => {
    if (!inside || run.text === '\n') return run
    const next: InlineRun = { text: run.text }
    if (on) next[mark] = true
    return next
  })
}

/** Whether every non-space character from `start` to `end` has `mark` (toolbar state). */
export function hasMark(runs: InlineRun[], start: number, end: number, mark: 'b' | 'i'): boolean {
  let at = 0
  let any = false
  for (const run of runs) {
    const a = at
    const z = at + run.text.length
    at = z
    // A collapsed caret reads the run it sits in (or, at a boundary, the one before it).
    const touches = start === end ? start > a && start <= z : z > start && a < end
    if (!touches || !run.text.trim()) continue
    if (!run[mark]) return false
    any = true
  }
  return any
}
