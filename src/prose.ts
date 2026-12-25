import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'

const CODE_BLOCKS = new Set(['fence', 'code_block', 'math_block'])

export type ProseSegment = {
  line: number
  /** Where `text` starts in its line. */
  from: number
  text: string
}

type LineBlock = { start: number; end: number; code: boolean }

export function isEscaped(text: string, at: number): boolean {
  let count = 0
  while (at > count && text[at - count - 1] === '\\') count++
  return count % 2 === 1
}

/** The lines the block parser reads as one: a paragraph, or a block of code. */
function lineBlocks(lines: readonly string[], md: MarkdownIt): LineBlock[] {
  const tokens: Token[] = []
  md.block.parse(lines.join('\n'), md, {}, tokens)
  const blocks: LineBlock[] = []
  let next = 0
  const add = (start: number, end: number, code: boolean) => {
    for (; next < start; next++)
      blocks.push({ start: next, end: next + 1, code: false })
    if (end <= next) return
    blocks.push({ start: next, end, code })
    next = end
  }
  for (const { type, map } of tokens)
    if (map && (type === 'inline' || CODE_BLOCKS.has(type)))
      add(map[0], Math.min(map[1], lines.length), type !== 'inline')
  add(lines.length, lines.length, false)
  return blocks
}

function outsideCodeSpans(text: string): [number, number][] {
  const runs = [...text.matchAll(/`+/g)]
  const outside: [number, number][] = []
  let at = 0
  let next = 0
  for (const { index, 0: open } of text.matchAll(/\\[^\n]|`+/g)) {
    if (index < at || open[0] !== '`') continue
    while (next < runs.length && runs[next]!.index < index + open.length) next++
    for (let i = next; i < runs.length; i++) {
      if (runs[i]![0].length !== open.length) continue
      outside.push([at, index])
      at = runs[i]!.index + open.length
      break
    }
  }
  outside.push([at, text.length])
  return outside
}

/** The text of `lines` outside code and math blocks and code spans. */
export function proseIn(
  lines: readonly string[],
  md: MarkdownIt,
): ProseSegment[] {
  const segments: ProseSegment[] = []
  for (const { start, end, code } of lineBlocks(lines, md)) {
    if (code) continue
    const text = lines.slice(start, end).join('\n')
    let line = start
    let lineAt = 0
    for (const [from, to] of outsideCodeSpans(text)) {
      let at = from
      for (const part of text.slice(from, to).split('\n')) {
        while (lineAt + lines[line]!.length < at)
          lineAt += lines[line++]!.length + 1
        if (part) segments.push({ line, from: at - lineAt, text: part })
        at += part.length + 1
      }
    }
  }
  return segments
}
