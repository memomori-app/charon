import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import { uniqueIds, type IdScope } from './ids.ts'
import { mathSource } from './math.ts'
import { decodePath } from './syntax.ts'

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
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

export function inlineText(tokens: readonly Token[]): string {
  return tokens.map(wordsOf).join('').replace(/\s+/g, ' ').trim()
}

export type HeadingToken = {
  open: Token
  level: number
  text: string
  line: number
  /** Whether it stands in a quote, list or callout. */
  nested: boolean
  /** The `:::` containers around it, outermost first. */
  containers: readonly Token[]
}

export function headingTokens(tokens: readonly Token[]): HeadingToken[] {
  const found: HeadingToken[] = []
  let containers: readonly Token[] = []
  let depth = 0
  tokens.forEach((open, i) => {
    if (open.tag === 'blockquote') depth += open.nesting
    else if (open.type === 'container_open') containers = [...containers, open]
    else if (open.type === 'container_close')
      containers = containers.slice(0, -1)
    else depth += open.nesting
    if (open.type !== 'heading_open') return
    const inline = tokens[i + 1]
    found.push({
      open,
      level: Number(open.tag.slice(1)),
      text: inline?.type === 'inline' ? inlineText(inline.children ?? []) : '',
      line: open.map?.[0] ?? -1,
      nested: depth > 1,
      containers,
    })
  })
  return found
}

export function headingIdPlugin(md: MarkdownIt) {
  md.core.ruler.push('heading_ids', (state) => {
    const alone = uniqueIds()
    const scope: IdScope | undefined = state.env?.ids
    const moved = new Map<string, string>()
    const claim = (token: Token, id: string) => {
      const own = alone.unique(id)
      const given = scope ? scope.unique(id) : own
      if (given !== own) moved.set(own, given)
      token.attrSet('id', given)
    }
    const inline = state.tokens.flatMap(({ children }) => children ?? [])
    const headings = headingTokens(state.tokens)
    for (const { open } of headings) {
      const authored = open.attrGet('id')
      if (authored) claim(open, authored)
    }
    for (const token of [...state.tokens, ...inline])
      if (token.type === 'block_anchor') claim(token, `^${token.meta.id}`)
    for (const { open, text } of headings) {
      if (open.attrGet('id')) continue
      const slug = slugify(text)
      if (slug) claim(open, slug)
    }
    if (!moved.size) return
    for (const token of inline) {
      const href = token.type === 'link_open' ? token.attrGet('href') : null
      if (!href?.startsWith('#')) continue
      const id = moved.get(decodePath(href.slice(1)))
      if (id !== undefined) token.attrSet('href', `#${id}`)
    }
  })
}
