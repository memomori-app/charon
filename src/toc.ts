import { headingTokens } from './headings.ts'
import { normalizeNewlines, parseNote } from './markdown.ts'

export { slugify } from './headings.ts'

export type TocEntry = {
  level: number
  /** The words the heading shows, such as `Use npm` for ``Use `npm` ``. */
  text: string
  /** The heading's id on the rendered page; empty when it has none. */
  id: string
  line: number
}

/**
 * The note's sections: its headings with text, as the rendered page shows
 * them. A heading in a quote, list or callout has an id on the page but
 * starts no section, so it is not here.
 */
export function extractToc(source: string): TocEntry[] {
  return headingTokens(parseNote(source, { headingsOnly: true })).flatMap(
    ({ open, level, text, line }) =>
      text && open.level === 0
        ? [{ level, text, id: open.attrGet('id') ?? '', line }]
        : [],
  )
}

export type LineRange = { start: number; end: number }

const sameHeading = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase()

function sectionEnd(entries: readonly TocEntry[], index: number): number {
  const level = entries[index]!.level
  const next = entries.findIndex(
    (entry, i) => i > index && entry.level <= level,
  )
  return next < 0 ? entries.length : next
}

/**
 * The index of the heading that `headings` names, each one under the one
 * before, as `[[note#Part#Step]]` names them; -1 when there is none.
 */
export function findHeading(
  entries: readonly TocEntry[],
  headings: readonly string[],
): number {
  let found = -1
  let from = 0
  let to = entries.length
  for (const heading of headings) {
    found = -1
    for (let i = from; i < to && found < 0; i++)
      if (sameHeading(entries[i]!.text, heading)) found = i
    if (found < 0) return -1
    from = found + 1
    to = sectionEnd(entries, found)
  }
  return found
}

/**
 * The lines of the section `headings` names, from its heading to the line
 * before the next heading of its level or above; none when it has no heading.
 */
export function findSection(
  source: string,
  headings: readonly string[],
): LineRange | null {
  const entries = extractToc(source)
  const found = findHeading(entries, headings)
  if (found < 0) return null
  const next = sectionEnd(entries, found)
  return {
    start: entries[found]!.line,
    end:
      next < entries.length
        ? entries[next]!.line - 1
        : normalizeNewlines(source).split('\n').length - 1,
  }
}
