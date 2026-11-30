export function fenceMask(lines: readonly string[]): boolean[] {
  const mask: boolean[] = []
  let fence: string | null = null

  for (const line of lines) {
    const opener = fenceDelimiter(line)
    if (fence === null) {
      mask.push(opener !== null)
      if (opener !== null) fence = opener
    } else {
      mask.push(true)
      if (
        opener !== null &&
        opener[0] === fence[0] &&
        opener.length >= fence.length
      ) {
        fence = null
      }
    }
  }

  return mask
}

function fenceDelimiter(line: string): string | null {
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
  return rest.match(/^(`{3,}|~{3,})/)?.[1] ?? null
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
    if (last > i || fenceDelimiter(out[i]!) !== null) fenced = fenceMask(out)
    i = last
  }
  return out
}
