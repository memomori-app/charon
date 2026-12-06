import { decodeHTML } from 'entities'
import { HEADING_ANCHOR_CLASS } from './heading-links.ts'
import {
  elements,
  hasClass,
  openingTag,
  replaceOpeningTags,
  withClass,
  type Rewritten,
} from './html.ts'
import { WIKILINK_BROKEN_CLASS, WIKILINK_CLASS, isFilePath } from './syntax.ts'
import { slugify } from './toc.ts'
import { parseWikiTarget, type WikiTarget } from './wiki-target.ts'

export type LinkResolver = {
  file?: (path: string) => string | undefined
  wiki?: (name: string) => string | undefined
  /** The id of `heading` on the page `[[name]]` names, such as `{#id}`'s. */
  heading?: (name: string, heading: string) => string | undefined
}

const MARKDOWN_HREF_RE = /^([^#?]+\.md)(#.*)?$/

const ANCHOR_RE = new RegExp(
  `<a\\b[^>]*class="${HEADING_ANCHOR_CLASS}"[^>]*>[^<]*</a>`,
  'g',
)

/** The ids of the headings in `html`, by their plain text in lower case. */
function headingIds(html: string): Map<string, string> {
  const ids = new Map<string, string>()
  for (const { attributes, inner } of elements(html, 'h[1-6]')) {
    const text = decodeHTML(
      inner.replace(ANCHOR_RE, '').replace(/<[^>]+>/g, ''),
    )
      .trim()
      .toLowerCase()
    if (attributes.id && !ids.has(text)) ids.set(text, attributes.id)
  }
  return ids
}

export function resolveLinks(html: string, resolver: LinkResolver): Rewritten {
  const broken: string[] = []
  let here: Map<string, string> | undefined
  const fragmentOf = (target: WikiTarget): string => {
    if (target.subpath?.kind !== 'heading') return ''
    const heading = target.subpath.headings.at(-1)!
    const id = target.path
      ? resolver.heading?.(target.path, heading)
      : (here ??= headingIds(html)).get(heading.toLowerCase())
    return `#${id ?? slugify(heading)}`
  }
  const resolved = replaceOpeningTags(html, 'a', (_, attributes) => {
    const id = attributes['data-link-id']
    if (
      resolver.wiki &&
      hasClass(attributes, WIKILINK_CLASS) &&
      id !== undefined
    ) {
      const target = parseWikiTarget(id)
      const href = target.path ? resolver.wiki(target.path) : ''
      if (href === undefined) {
        broken.push(`link [[${id}]]`)
        return openingTag('a', withClass(attributes, WIKILINK_BROKEN_CLASS))
      }
      return openingTag('a', {
        href: `${href}${fragmentOf(target)}`,
        ...attributes,
      })
    }
    const match = resolver.file
      ? attributes.href?.match(MARKDOWN_HREF_RE)
      : null
    if (!match || !isFilePath(match[1]!)) return undefined
    const href = resolver.file!(decodeURIComponent(match[1]!))
    if (href === undefined) {
      broken.push(`link ${match[1]}`)
      return undefined
    }
    return openingTag('a', { ...attributes, href: `${href}${match[2] ?? ''}` })
  })
  return { html: resolved, broken }
}
