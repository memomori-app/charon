import {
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
}

const MARKDOWN_HREF_RE = /^([^#?]+\.md)(#.*)?$/

function fragmentOf(target: WikiTarget): string {
  return target.subpath?.kind === 'heading'
    ? `#${slugify(target.subpath.headings.at(-1)!)}`
    : ''
}

export function resolveLinks(html: string, resolver: LinkResolver): Rewritten {
  const broken: string[] = []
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
