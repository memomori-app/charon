export type Delimiter = ',' | '\t'

const QUOTE = 34
const LF = 10
const CR = 13
const BOM = 0xfeff

const isBreak = (code: number) => code === LF || code === CR

const nextLine = (text: string, at: number) =>
  at + (text.startsWith('\r\n', at) ? 2 : 1)

/**
 * The rows of a CSV or TSV text. A blank line is an empty field in a table of
 * one column, and nothing in a wider one.
 */
export function parseDelimited(text: string, delimiter: Delimiter): string[][] {
  const rows: string[][] = []
  const blank = new Set<string[]>()
  const divider = delimiter.charCodeAt(0)
  let at = text.charCodeAt(0) === BOM ? 1 : 0

  const readQuoted = () => {
    let field = ''
    for (;;) {
      const from = at
      const quote = text.indexOf('"', from)
      at = quote < 0 ? text.length : quote + 1
      field += text.slice(from, quote < 0 ? undefined : quote)
      if (text.charCodeAt(at) !== QUOTE) return field
      field += '"'
      at++
    }
  }

  const readField = () => {
    let field = ''
    if (text.charCodeAt(at) === QUOTE) {
      at++
      field = readQuoted()
    }
    const from = at
    for (; at < text.length; at++) {
      const code = text.charCodeAt(at)
      if (code === divider || isBreak(code)) break
    }
    return field + text.slice(from, at)
  }

  while (at < text.length) {
    const row: string[] = []
    if (isBreak(text.charCodeAt(at))) {
      row.push('')
      blank.add(row)
    } else {
      row.push(readField())
      while (text.charCodeAt(at) === divider) {
        at++
        row.push(readField())
      }
    }
    rows.push(row)
    if (at < text.length) at = nextLine(text, at)
  }

  while (rows.length && blank.has(rows.at(-1)!)) rows.pop()
  const wide = rows.some((written) => !blank.has(written) && written.length > 1)
  return wide ? rows.filter((written) => !blank.has(written)) : rows
}
