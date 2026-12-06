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

export function deduplicateId(id: string, usedIds: Set<string>): string {
  if (usedIds.has(id)) {
    let i = 1
    while (usedIds.has(`${id}-${i}`)) i++
    id = `${id}-${i}`
  }
  usedIds.add(id)
  return id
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
    const used = new Set<string>(state.env?.takenIds ?? [])
    const headings = headingTokens(state.tokens)
    for (const { open } of headings) {
      const authored = open.attrGet('id')
      if (authored) open.attrSet('id', deduplicateId(authored, used))
    }
    for (const { open, text } of headings) {
      if (open.attrGet('id')) continue
      const slug = slugify(text)
      if (slug) open.attrSet('id', deduplicateId(slug, used))
    }
    return true
  })
}
