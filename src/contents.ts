import { escapeHtml } from './escape-html.ts'
import type { Heading } from './heading-links.ts'

export type ContentsGroup = { top: Heading; subs: Heading[] }

export type ContentsOptions = {
  /** The list's label and accessible name; default: On this page. */
  label?: string
  /** The fewest h2s a page needs for a list; default: 3. */
  minHeadings?: number
}

/**
 * The page's h2s, each with the h3s under it, or none when the page has fewer
 * than `minHeadings` h2s.
 */
export function contentsGroups(
  headings: Heading[],
  minHeadings = 3,
): ContentsGroup[] {
  const tops = headings.filter((heading) => heading.level === 2)
  if (tops.length < minHeadings) return []
  return tops.map((top) => {
    const from = headings.indexOf(top)
    const next = headings.findIndex((h, i) => i > from && h.level === 2)
    return { top, subs: headings.slice(from + 1, next < 0 ? undefined : next) }
  })
}

/**
 * The "On this page" list that goes after the h1, styled by `contents.css`,
 * or an empty string when the page has too few sections.
 */
export function contentsHtml(
  headings: Heading[],
  { label = 'On this page', minHeadings }: ContentsOptions = {},
): string {
  const groups = contentsGroups(headings, minHeadings)
  if (!groups.length) return ''
  const link = ({ id, text }: Heading) => `<a href="#${id}">${text}</a>`
  const nested = headings.some((heading) => heading.level === 3)
  const items = groups.map(({ top, subs }) =>
    nested
      ? `<li><span>${link(top)}</span><ul>${subs.map((sub) => `<li>${link(sub)}</li>`).join('')}</ul></li>`
      : `<li>${link(top)}</li>`,
  )
  const named = escapeHtml(label)
  return [
    `<nav aria-label="${named}" class="not-prose charon-docs-contents charon-docs-contents-inline${nested ? ' charon-docs-contents-nested' : ''}">`,
    `<p class="charon-docs-label">${named}</p>`,
    `<ul>${items.join('')}</ul>`,
    '</nav>',
  ].join('')
}
