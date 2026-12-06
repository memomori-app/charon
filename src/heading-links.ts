import { decodeHTML } from 'entities'
import { escapeHtml } from './escape-html.ts'
import {
  hasClass,
  openingTag,
  replaceElements,
  replaceNested,
  replaceOpeningTags,
  withClass,
} from './html.ts'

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
const ANNOTATION_RE =
  /<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/

/**
 * A heading's words from its inner HTML, as `extractToc` reads them from the
 * Markdown: math as its LaTeX, an image as its alt text, no footnote marks.
 */
export function headingText(inner: string): string {
  const latex = (text: string) => `<i>${escapeHtml(decodeHTML(text))}</i>`
  const words = replaceNested(
    replaceNested(
      inner.replace(ANCHOR_RE, ''),
      'span',
      (attributes) =>
        hasClass(attributes, 'katex') || hasClass(attributes, 'katex-error'),
      ({ attributes, inner }) =>
        hasClass(attributes, 'katex-error')
          ? latex(escapeHtml(attributes.title ?? ''))
          : latex(inner.match(ANNOTATION_RE)?.[1] ?? ''),
    ),
    'sup',
    (attributes) => hasClass(attributes, 'footnote-ref'),
    () => '',
  )
  const withAlt = replaceOpeningTags(words, 'img', (_, attributes) =>
    escapeHtml(attributes.alt ?? ''),
  )
  return decodeHTML(withAlt.replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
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
      const text = headingText(inner)
      headings.push({ level, id, text, html: escapeHtml(text) })
      const label = escapeHtml(anchorLabel(text))
      return `${openingTag(tag, withClass(attributes, LINKED_HEADING_CLASS))}${inner} <a href="#${escapeHtml(id)}" aria-label="${label}" class="${HEADING_ANCHOR_CLASS}">#</a></${tag}>`
    },
  )
  return { html: linked, headings }
}
