import { decodeHTML } from 'entities'
import { escapeHtml } from './escape-html.ts'
import { openingTag, replaceElements, withClass } from './html.ts'

export const LINKED_HEADING_CLASS = 'charon-heading'
export const HEADING_ANCHOR_CLASS = 'charon-anchor'

export type Heading = {
  level: number
  id: string
  /** The heading's plain text, as `extractToc` gives it, such as `Fares & hours`. */
  text: string
  /** The same text, escaped for HTML, such as `Fares &amp; hours`. */
  html: string
}

const ANCHOR_RE = new RegExp(
  `<a\\b[^>]*class="${HEADING_ANCHOR_CLASS}"[^>]*>#</a>`,
  'g',
)

/** A heading's text from its inner HTML, without tags or anchor, escaped. */
export function headingText(inner: string): string {
  return inner
    .replace(ANCHOR_RE, '')
    .replace(/<[^>]+>/g, '')
    .trim()
}

export type HeadingOptions = {
  levels?: number[]
  /** The anchor's label, from the heading's plain text; Charon escapes it. */
  anchorLabel?: (text: string) => string
}

export function linkHeadings(
  html: string,
  {
    levels = [2, 3],
    anchorLabel = (text) => `Link to ${text}`,
  }: HeadingOptions = {},
): { html: string; headings: Heading[] } {
  const headings: Heading[] = []
  const linked = replaceElements(
    html,
    'h[1-6]',
    ({ tag, attributes, inner }) => {
      const level = Number(tag.slice(1))
      const { id } = attributes
      if (!id || !levels.includes(level)) return undefined
      const html = headingText(inner)
      const text = decodeHTML(html)
      headings.push({ level, id, text, html })
      const label = escapeHtml(anchorLabel(text))
      return `${openingTag(tag, withClass(attributes, LINKED_HEADING_CLASS))}${inner} <a href="#${escapeHtml(id)}" aria-label="${label}" class="${HEADING_ANCHOR_CLASS}">#</a></${tag}>`
    },
  )
  return { html: linked, headings }
}
