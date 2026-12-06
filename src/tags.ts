import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import { parse } from 'yaml'
import { parseFrontmatter, stripFrontmatter } from './frontmatter.ts'
import { EMBED_INLINE_RE, WIKILINK_RE } from './syntax.ts'
import { fenceMask, splitCodeSpans, stripComments } from './source-scan.ts'
import { escapeHtml } from './escape-html.ts'

export const TAG_CLASS = 'tag'
export const TAG_ATTR = 'data-tag'
export const FRONTMATTER_TAG_KEYS: readonly string[] = ['tags', 'tag']

const MAX_TAG_BYTES = 128
const encoder = new TextEncoder()
const TAG_BODY = String.raw`[\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*`
const INLINE_TAG_RE = new RegExp(`#(${TAG_BODY})`, 'gu')
const WHOLE_TAG_RE = new RegExp(`^${TAG_BODY}$`, 'u')
const NUMERIC_RE = /^\p{N}+$/u
const ANCHOR_OPEN_RE = /^<a[\s>]/i
const ANCHOR_CLOSE_RE = /^<\/a\s*>/i

export function foldTag(raw: string): string | null {
  const tag = raw
    .trim()
    .replace(/^#/, '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()
  if (!WHOLE_TAG_RE.test(tag)) return null
  if (encoder.encode(tag).length > MAX_TAG_BYTES) return null
  return tag
}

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
  const raw = parseFrontmatter(source)?.raw
  if (!raw) return []
  let fields: unknown
  try {
    fields = parse(raw)
  } catch {
    return []
  }
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return []
  const written: string[] = []
  for (const key of FRONTMATTER_TAG_KEYS) {
    const value = (fields as Record<string, unknown>)[key]
    if (typeof value === 'string') written.push(...value.split(/[\s,]+/))
    else if (typeof value === 'number') written.push(String(value))
    else if (Array.isArray(value))
      for (const item of value)
        if (typeof item === 'string' || typeof item === 'number')
          written.push(String(item))
  }
  return written.flatMap((tag) => foldTag(tag) ?? [])
}

/** What renders as no tag: embeds, wikilinks, HTML tags and link text. */
const MASKED_RE = new RegExp(
  `${EMBED_INLINE_RE.source}|${WIKILINK_RE.source}|<[A-Za-z/][^<>\\n]*>|!?\\[[^\\]\\n]*\\](?:\\([^)\\n]*\\)|\\[[^\\]\\n]*\\])`,
  'g',
)

function tagAt(
  text: string,
  match: RegExpExecArray,
  startsWord: boolean,
): string | null {
  const boundary =
    match.index === 0 ? startsWord : /\s/u.test(text[match.index - 1]!)
  if (!boundary || NUMERIC_RE.test(match[1]!)) return null
  return foldTag(match[1]!)
}

export function noteTags(source: string): string[] {
  const tags = new Set(frontmatterTags(source))
  const lines = stripComments(stripFrontmatter(source).split('\n'))
  const fenced = fenceMask(lines)
  lines.forEach((line, i) => {
    if (fenced[i]) return
    const prose = splitCodeSpans(line)
      .map((segment) => (segment.code ? '`' : segment.text))
      .join('')
      .replace(MASKED_RE, (masked) => '`'.repeat(masked.length))
    for (const match of prose.matchAll(INLINE_TAG_RE)) {
      const tag = tagAt(prose, match, true)
      if (tag) tags.add(tag)
    }
  })
  return [...tags].sort()
}

function splitTags(
  state: { Token: typeof Token },
  token: Token,
  startsWord: boolean,
): Token[] {
  const text = token.content
  const out: Token[] = []
  let at = 0
  const push = (type: string, content: string, tag?: string) => {
    const part = new state.Token(type, '', 0)
    part.content = content
    part.level = token.level
    if (tag) part.meta = { tag }
    out.push(part)
  }
  for (const match of text.matchAll(INLINE_TAG_RE)) {
    const tag = tagAt(text, match, startsWord)
    if (!tag) continue
    if (match.index > at) push('text', text.slice(at, match.index))
    push('tag', match[0], tag)
    at = match.index + match[0].length
  }
  if (out.length === 0) return [token]
  if (at < text.length) push('text', text.slice(at))
  return out
}

export function tagPlugin(md: MarkdownIt) {
  md.renderer.rules.tag = (tokens, index) => {
    const token = tokens[index]!
    return `<a class="${TAG_CLASS}" ${TAG_ATTR}="${escapeHtml(token.meta.tag)}">${escapeHtml(token.content)}</a>`
  }

  md.core.ruler.before('text_join', 'tags', (state) => {
    for (const block of state.tokens) {
      if (
        block.type !== 'inline' ||
        !block.children ||
        !block.content.includes('#')
      )
        continue
      let linked = 0
      const children: Token[] = []
      for (const child of block.children) {
        const html = child.type === 'html_inline' ? child.content : ''
        if (child.type === 'link_open' || ANCHOR_OPEN_RE.test(html)) linked++
        if (child.type === 'link_close' || ANCHOR_CLOSE_RE.test(html))
          linked = Math.max(0, linked - 1)
        if (
          child.type !== 'text' ||
          linked > 0 ||
          !child.content.includes('#')
        ) {
          children.push(child)
          continue
        }
        const before = children.at(-1)
        const startsWord =
          !before ||
          before.type === 'softbreak' ||
          before.type === 'hardbreak' ||
          (before.type === 'text' && /\s$/u.test(before.content))
        children.push(...splitTags(state, child, startsWord))
      }
      block.children = children
    }
  })
}
