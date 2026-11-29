import { stripFrontmatter } from './frontmatter.ts'
import { EMBED_INLINE_RE, TRAILING_BLOCK_ID_RE, WIKILINK_RE } from './syntax.ts'
import { fenceMask, stripComments } from './source-scan.ts'
import { refLabel } from './wiki-target.ts'

export type TocEntry = {
  level: number
  text: string
  id: string
  line: number
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

const IMAGE_RE = /!\[([^\]]*)\]\([^)\s]*\)/g
const LINK_RE = /\[([^\]]*)\]\([^)\s]*\)/g
const INDENTED_CODE_RE = /^(?: {4,}|\t)/
const ATTRS_RE = /\s*\{[^}]*\}\s*$/
const ATTRS_ID_RE = /\{[^}]*#([A-Za-z0-9_-]+)[^}]*\}\s*$/
const EMBED = new RegExp(EMBED_INLINE_RE.source, 'g')
const WIKI = new RegExp(WIKILINK_RE.source, 'g')

export function headingLabel(raw: string): string {
  return raw
    .replace(TRAILING_BLOCK_ID_RE, '')
    .replace(ATTRS_RE, '')
    .replace(EMBED, '')
    .replace(WIKI, (_match, ref: string) => refLabel(ref))
    .replace(IMAGE_RE, '$1')
    .replace(LINK_RE, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

function authoredId(raw: string): string | null {
  return raw.match(ATTRS_ID_RE)?.[1] ?? null
}

export function deduplicateId(id: string, usedIds: Set<string>): string {
  if (usedIds.has(id)) {
    let i = 1
    while (usedIds.has(`${id}-${i}`)) i++
    id = `${id}-${i}`
  }
  usedIds.add(id)
  return id
}

export function headingAnchors(source: string): Map<number, string> {
  return new Map(extractToc(source).map((entry) => [entry.line, entry.id]))
}

export function extractToc(source: string): TocEntry[] {
  const entries: TocEntry[] = []
  const usedIds = new Set<string>()
  const lines = stripComments(stripFrontmatter(source).split('\n'))
  const fenced = fenceMask(lines)

  for (let i = 0; i < lines.length; i++) {
    if (fenced[i]) continue
    const line = lines[i]
    if (INDENTED_CODE_RE.test(line)) continue
    const trimmed = line.trimStart()

    const atxMatch = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (atxMatch) {
      const level = atxMatch[1].length
      const raw = atxMatch[2].replace(/\s*#+\s*$/, '').trim()
      const text = headingLabel(raw)
      if (text) {
        const id = deduplicateId(authoredId(raw) ?? slugify(text), usedIds)
        entries.push({ level, text, id, line: i })
      }
      continue
    }

    const nextLine = lines[i + 1]
    if (nextLine && trimmed.length > 0 && !fenced[i + 1]) {
      const nextTrimmed = nextLine.trimStart()
      const setextLevel = /^={2,}\s*$/.test(nextTrimmed)
        ? 1
        : /^-{2,}\s*$/.test(nextTrimmed)
          ? 2
          : null
      if (setextLevel !== null) {
        const text = headingLabel(trimmed)
        const id = deduplicateId(authoredId(trimmed) ?? slugify(text), usedIds)
        entries.push({ level: setextLevel, text, id, line: i })
        i++ // skip underline
      }
    }
  }

  return entries
}
