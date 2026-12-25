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
  BLOCK_ID_ATTR,
  decodePath,
  EMBED_FROM_ATTR,
  WIKILINK_BROKEN_CLASS,
  WIKILINK_CLASS,
  isFilePath,
} from './syntax.ts'
import { slugify } from './toc.ts'
import {
  parseWikiTarget,
  type WikiSubpath,
  type WikiTarget,
} from './wiki-target.ts'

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

/** The ids in `html` of its headings, by their text, and of its blocks. */
function placesIn(html: string): (subpath: WikiSubpath) => string | undefined {
  const headings = new Map<string, string>()
  const blocks = new Map<string, string>()
  for (const { attributes, inner } of elements(html, 'h[1-6]')) {
    const text = headingText(inner).toLowerCase()
    if (attributes.id && !headings.has(text)) headings.set(text, attributes.id)
  }
  replaceOpeningTags(html, 'span|div', (_, { id, [BLOCK_ID_ATTR]: block }) => {
    if (id && block !== undefined && !blocks.has(block)) blocks.set(block, id)
    return undefined
  })
  return (subpath) => {
    if (subpath.kind === 'block') return blocks.get(subpath.id)
    if (subpath.kind === 'heading')
      return headings.get(subpath.headings.at(-1)!.toLowerCase())
    return undefined
  }
}

/** Links each `[[#place]]` in a note to that place, before others join it. */
export function linkOwnPlaces(html: string): string {
  let places: ReturnType<typeof placesIn> | undefined
  return replaceOpeningTags(html, 'a', (_, attributes) => {
    const target = attributes['data-link-id']
    if (!target?.startsWith('#') || !hasClass(attributes, WIKILINK_CLASS))
      return undefined
    const id = (places ??= placesIn(html))(parseWikiTarget(target).subpath)
    return id && openingTag('a', { href: `#${id}`, ...attributes })
  })
}

export function resolveLinks(html: string, resolver: LinkResolver): Rewritten {
  const broken: string[] = []
  const fragmentOf = ({ path, subpath }: WikiTarget): string => {
    if (subpath.kind === 'block') return `#^${subpath.id}`
    if (subpath.kind !== 'heading') return ''
    const heading = subpath.headings.at(-1)!
    const id = path ? resolver.heading?.(path, heading) : undefined
    return `#${id ?? slugify(heading)}`
  }
  const resolved = replaceOpeningTags(
    linkOwnPlaces(html),
    'a',
    (_, written) => {
      const { [EMBED_FROM_ATTR]: embed, ...attributes } = written
      const id = attributes['data-link-id']
      if (
        resolver.wiki &&
        hasClass(attributes, WIKILINK_CLASS) &&
        id !== undefined
      ) {
        const target = parseWikiTarget(id)
        if (!target.path && attributes.href) return undefined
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
      return openingTag('a', {
        ...attributes,
        href: `${href}${match[2] ?? ''}`,
      })
    },
  )
  return { html: resolved, broken }
}
