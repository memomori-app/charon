import { headingTokens, type HeadingToken } from './headings.ts'
import type { ContainerNode } from './containers.ts'
import { normalizeNewlines, parseNote, type SyntaxOptions } from './markdown.ts'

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
 * starts no section, so it is not here. One in a `:::` container is, unless
 * the container is drawn as a quote.
 */
export function extractToc(
  source: string,
  options?: SyntaxOptions,
): TocEntry[] {
  return sectionHeadings(source, options).map(entryOf)
}

function sectionHeadings(
  source: string,
  options?: SyntaxOptions,
): HeadingToken[] {
  return headingTokens(
    parseNote(source, { ...options, headingsOnly: true }),
  ).filter(({ text, nested }) => text && !nested)
}

const entryOf = ({ open, level, text, line }: HeadingToken): TocEntry => ({
  level,
  text,
  id: open.attrGet('id') ?? '',
  line,
})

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
 * A section never ends inside a container it did not start in, nor runs past the
 * end of the one it did.
 */
export function findSection(
  source: string,
  headings: readonly string[],
  options?: SyntaxOptions,
): LineRange | null {
  const sections = sectionHeadings(source, options)
  const found = findHeading(sections.map(entryOf), headings)
  if (found < 0) return null
  const { level, line, containers } = sections[found]!
  const next = sections.find(
    (other, i) =>
      i > found &&
      other.level <= level &&
      other.containers.every((container) => containers.includes(container)),
  )
  const container = containers.at(-1)
  const ends = [normalizeNewlines(source).split('\n').length - 1]
  if (next) ends.push(next.line - 1)
  if (container) {
    const { closed } = container.meta as ContainerNode
    ends.push(container.map![1] - (closed ? 2 : 1))
  }
  return { start: line, end: Math.min(...ends) }
}
