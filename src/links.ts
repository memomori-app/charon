import { headingText } from './heading-links.ts'
import {
  elements,
  hasClass,
  openingTag,
  replaceOpeningTags,
  withClass,
  type Rewritten,
} from './html.ts'
import {
  decodePath,
  EMBED_FROM_ATTR,
  WIKILINK_BROKEN_CLASS,
  WIKILINK_CLASS,
  isFilePath,
} from './syntax.ts'
import { slugify } from './toc.ts'
import { parseWikiTarget, type WikiTarget } from './wiki-target.ts'

export type LinkResolver = {
  /**
   * The URL of a Markdown file a link names, relative to the page; or, with
   * `embed`, relative to that note in the asset folder, which the page embeds.
   */
  file?: (path: string, embed?: string) => string | undefined
  wiki?: (name: string) => string | undefined
  /** The id of `heading` on the page `[[name]]` names, such as `{#id}`'s. */
  heading?: (name: string, heading: string) => string | undefined
}

const MARKDOWN_HREF_RE = /^([^#?]+\.md)(#.*)?$/

/** The ids of the headings in `html`, by their plain text in lower case. */
function headingIds(html: string): Map<string, string> {
  const ids = new Map<string, string>()
  for (const { attributes, inner } of elements(html, 'h[1-6]')) {
    const text = headingText(inner).toLowerCase()
    if (attributes.id && !ids.has(text)) ids.set(text, attributes.id)
  }
  return ids
}

export function resolveLinks(html: string, resolver: LinkResolver): Rewritten {
  const broken: string[] = []
  let here: Map<string, string> | undefined
  const fragmentOf = ({ path, subpath }: WikiTarget): string => {
    if (subpath.kind === 'block') return `#^${subpath.id}`
    if (subpath.kind !== 'heading') return ''
    const heading = subpath.headings.at(-1)!
    const id = path
      ? resolver.heading?.(path, heading)
      : (here ??= headingIds(html)).get(heading.toLowerCase())
    return `#${id ?? slugify(heading)}`
  }
  const resolved = replaceOpeningTags(html, 'a', (_, written) => {
    const { [EMBED_FROM_ATTR]: embed, ...attributes } = written
    const id = attributes['data-link-id']
    if (
      resolver.wiki &&
      hasClass(attributes, WIKILINK_CLASS) &&
      id !== undefined
    ) {
      const target = parseWikiTarget(id)
      const href = target.path ? resolver.wiki(target.path) : ''
      if (href === undefined || target.subpath.kind === 'invalid') {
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
    if (!match || !isFilePath(match[1]!))
      return embed === undefined ? undefined : openingTag('a', attributes)
    const href = resolver.file!(decodePath(match[1]!), embed)
    if (href === undefined) {
      broken.push(`link ${match[1]}`)
      return openingTag('a', attributes)
    }
    return openingTag('a', { ...attributes, href: `${href}${match[2] ?? ''}` })
  })
  return { html: resolved, broken }
}
