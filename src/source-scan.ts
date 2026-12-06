/** A fenced code block: its opening and closing lines, fence and info. */
export type FencedBlock = {
  start: number
  /** The closing line; one past the last line when the block never closes. */
  end: number
  closed: boolean
  fence: string
  info: string
}

/** A fence line, in a quote or not, with up to three spaces before it. */
function fenceLine(line: string): { fence: string; info: string } | null {
  const first = line[0]
  if (first !== ' ' && first !== '>' && first !== '`' && first !== '~')
    return null
  let rest = line
  for (;;) {
    const indent = rest.length - rest.replace(/^ */, '').length
    if (indent > 3) return null
    rest = rest.slice(indent)
    if (!rest.startsWith('>')) break
    rest = rest.slice(1).replace(/^ /, '')
  }
  const match = rest.match(/^(`{3,}|~{3,})(.*)$/)
  if (!match) return null
  const info = match[2]!.trim()
  return match[1]![0] === '`' && info.includes('`')
    ? null
    : { fence: match[1]!, info }
}

/**
 * The fenced code blocks in `lines`, as CommonMark reads them: a block closes
 * on a fence of its own character, as long or longer, with no info.
 */
export function fencedBlocks(lines: readonly string[]): FencedBlock[] {
  const blocks: FencedBlock[] = []
  for (let i = 0; i < lines.length; i++) {
    const opener = fenceLine(lines[i]!)
    if (!opener) continue
    let end = i + 1
    for (; end < lines.length; end++) {
      const closer = fenceLine(lines[end]!)
      if (
        closer &&
        !closer.info &&
        closer.fence[0] === opener.fence[0] &&
        closer.fence.length >= opener.fence.length
      )
        break
    }
    blocks.push({ start: i, end, closed: end < lines.length, ...opener })
    i = end
  }
  return blocks
}

/** Whether each line belongs to a fenced code block, its fences included. */
export function fenceMask(lines: readonly string[]): boolean[] {
  const mask = lines.map(() => false)
  for (const { start, end } of fencedBlocks(lines))
    for (let i = start; i <= end && i < lines.length; i++) mask[i] = true
  return mask
}

export function isEscaped(text: string, at: number): boolean {
  let count = 0
  while (at > count && text[at - count - 1] === '\\') count++
  return count % 2 === 1
}

export type SourceSegment = { text: string; code: boolean }

export function splitCodeSpans(line: string): SourceSegment[] {
  if (!line.includes('`')) return line ? [{ text: line, code: false }] : []
  const runs = [...line.matchAll(/`+/g)]
  const segments: SourceSegment[] = []
  let at = 0

  for (let i = 0; i < runs.length; i++) {
    const open = runs[i]!
    if (open.index < at) continue
    const close = runs.find(
      (run, j) =>
        j > i &&
        run.index >= open.index + open[0].length &&
        run[0].length === open[0].length,
    )
    if (!close) continue
    const end = close.index + close[0].length
    if (open.index > at)
      segments.push({ text: line.slice(at, open.index), code: false })
    segments.push({ text: line.slice(open.index, end), code: true })
    at = end
  }

  if (at < line.length) segments.push({ text: line.slice(at), code: false })
  return segments
}

function commentMarker(line: string, from = 0): number {
  if (!line.includes('%%', from)) return -1
  let at = 0
  for (const segment of splitCodeSpans(line)) {
    if (!segment.code)
      for (
        let found = segment.text.indexOf('%%');
        found >= 0;
        found = segment.text.indexOf('%%', found + 2)
      )
        if (at + found >= from && !isEscaped(line, at + found))
          return at + found
    at += segment.text.length
  }
  return -1
}

export function stripComments(lines: readonly string[]): string[] {
  const out = [...lines]
  let fenced = fenceMask(out)
  let i = 0
  while (i < out.length) {
    const start = fenced[i] ? -1 : commentMarker(out[i]!)
    if (start < 0) {
      i++
      continue
    }
    let last = i
    let end = commentMarker(out[i]!, start + 2)
    while (end < 0 && ++last < out.length)
      if (!fenced[last]) end = commentMarker(out[last]!)
    if (end < 0) break
    const rest = out[last]!.slice(end + 2)
    out[i] = out[i]!.slice(0, start) + (last === i ? rest : '')
    for (let between = i + 1; between < last; between++) out[between] = ''
    if (last > i) out[last] = rest
    if (last > i || fenceLine(out[i]!) !== null) fenced = fenceMask(out)
    i = last
  }
  return out
}
