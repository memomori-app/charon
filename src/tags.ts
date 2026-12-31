import { frontmatterFields } from './frontmatter.ts'
import { parseNote, type SyntaxOptions } from './markdown.ts'
import { foldTag } from './tag-syntax.ts'

export { TAG_ATTR, TAG_CLASS, foldTag, tagPlugin } from './tag-syntax.ts'

export const FRONTMATTER_TAG_KEYS: readonly string[] = ['tags', 'tag']

export function tagQuery(tag: string): string {
  return `#${tag} `
}

export function typingTag(query: string): string | null {
  return query.match(/(?:^|\s)#([^\s#]*)$/)?.[1] ?? null
}

export function completeTag(query: string, tag: string): string {
  return query.replace(/#[^\s#]*$/, tagQuery(tag))
}

export function frontmatterTags(source: string): string[] {
  let fields: Record<string, unknown>
  try {
    fields = frontmatterFields(source)
  } catch {
    return []
  }
  const written: string[] = []
  for (const key of FRONTMATTER_TAG_KEYS) {
    const value = fields[key]
    if (typeof value === 'string') written.push(...value.split(/[\s,]+/))
    else if (typeof value === 'number') written.push(String(value))
    else if (Array.isArray(value))
      for (const item of value)
        if (typeof item === 'string' || typeof item === 'number')
          written.push(String(item))
  }
  return written.flatMap((tag) => foldTag(tag) ?? [])
}

/** Every tag the note's page shows, and those its frontmatter lists. */
export function noteTags(source: string, options?: SyntaxOptions): string[] {
  const tags = new Set(frontmatterTags(source))
  for (const block of parseNote(source, options))
    for (const child of block.children ?? [])
      if (child.type === 'tag') tags.add(child.meta.tag)
  return [...tags].sort()
}
