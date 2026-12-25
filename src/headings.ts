import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import { mathSource } from './math.ts'

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export function uniqueIds(
  taken: Iterable<string> = [],
): (id: string) => string {
  const used = new Set(taken)
  const next = new Map<string, number>()
  return (id) => {
    let unique = id
    if (used.has(id)) {
      let i = next.get(id) ?? 1
      while (used.has(`${id}-${i}`)) i++
      next.set(id, i + 1)
      unique = `${id}-${i}`
    }
    used.add(unique)
    return unique
  }
}

function wordsOf(token: Token): string {
  switch (token.type) {
    case 'text':
    case 'code_inline':
    case 'emoji':
    case 'tag':
      return token.content
    case 'math_inline':
    case 'math_inline_block':
      return mathSource(token)
    case 'image':
      return inlineText(token.children ?? [])
    case 'softbreak':
    case 'hardbreak':
      return ' '
    default:
      return ''
  }
}

/**
 * The words a reader sees in inline tokens: math as its LaTeX, an image as its
 * alt text, and no HTML tags or footnote marks.
 */
export function inlineText(tokens: readonly Token[]): string {
  return tokens.map(wordsOf).join('').replace(/\s+/g, ' ').trim()
}

export type HeadingToken = {
  open: Token
  level: number
  text: string
  line: number
}

export function headingTokens(tokens: readonly Token[]): HeadingToken[] {
  const found: HeadingToken[] = []
  tokens.forEach((open, i) => {
    if (open.type !== 'heading_open') return
    const inline = tokens[i + 1]
    found.push({
      open,
      level: Number(open.tag.slice(1)),
      text: inline?.type === 'inline' ? inlineText(inline.children ?? []) : '',
      line: open.map?.[0] ?? -1,
    })
  })
  return found
}

export function headingIdPlugin(md: MarkdownIt) {
  md.core.ruler.push('heading_ids', (state) => {
    const unique = uniqueIds(state.env?.takenIds)
    const headings = headingTokens(state.tokens)
    for (const { open } of headings) {
      const authored = open.attrGet('id')
      if (authored) open.attrSet('id', unique(authored))
    }
    for (const token of state.tokens)
      for (const anchor of [token, ...(token.children ?? [])])
        if (anchor.type === 'block_anchor')
          anchor.attrSet('id', unique(`^${anchor.meta.id}`))
    for (const { open, text } of headings) {
      if (open.attrGet('id')) continue
      const slug = slugify(text)
      if (slug) open.attrSet('id', unique(slug))
    }
    return true
  })
}
