import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'

const MARKER_RE = /^\[!([a-z][\w-]*)\]([+-]?)[ \t]*/i

const TONES = new Map(
  Object.entries({
    note: 'info',
    info: 'info',
    todo: 'info',
    abstract: 'info',
    summary: 'info',
    tldr: 'info',
    tip: 'tip',
    hint: 'tip',
    success: 'tip',
    check: 'tip',
    done: 'tip',
    important: 'important',
    example: 'important',
    question: 'warning',
    help: 'warning',
    faq: 'warning',
    warning: 'warning',
    caution: 'warning',
    attention: 'warning',
    failure: 'danger',
    fail: 'danger',
    missing: 'danger',
    danger: 'danger',
    error: 'danger',
    bug: 'danger',
    quote: 'quote',
    cite: 'quote',
  }),
)

function titleOf(kind: string): string {
  const words = kind.replace(/[-_]+/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function closeOf(tokens: Token[], open: number): number {
  let depth = 0
  for (let i = open; i < tokens.length; i++) {
    depth += tokens[i]!.nesting
    if (depth === 0) return i
  }
  return -1
}

function splitAtBreak(
  children: Token[],
  TokenClass: typeof Token,
): { title: Token[]; body: Token[] } {
  const open: Token[] = []
  for (const [at, child] of children.entries()) {
    if (child.nesting === 1) open.push(child)
    else if (child.nesting === -1) open.pop()
    if (child.type !== 'softbreak' && child.type !== 'hardbreak') continue
    const copy = (token: Token, type: string, nesting: 1 | -1) =>
      Object.assign(new TokenClass(type, token.tag, nesting), {
        level: token.level,
        markup: token.markup,
      })
    const closed = open.map((token) =>
      copy(token, token.type.replace(/_open$/, '_close'), -1),
    )
    const reopened = open.map((token) =>
      Object.assign(copy(token, token.type, 1), {
        attrs: token.attrs?.map(([name, value]) => [name, value]) ?? null,
        meta: token.meta,
      }),
    )
    return {
      title: [...children.slice(0, at), ...closed.reverse()],
      body: [...reopened, ...children.slice(at + 1)],
    }
  }
  return { title: children, body: [] }
}

function retag(token: Token, type: string, tag: string) {
  token.type = type
  token.tag = tag
}

export function calloutPlugin(md: MarkdownIt) {
  for (const type of ['callout', 'callout_title'])
    for (const side of ['open', 'close'])
      md.renderer.rules[`${type}_${side}`] = (
        tokens,
        index,
        options,
        _,
        self,
      ) => self.renderToken(tokens, index, options)

  md.core.ruler.push('callouts', (state) => {
    const tokens = state.tokens
    for (let i = 0; i + 3 < tokens.length; i++) {
      const quote = tokens[i]!
      const open = tokens[i + 1]!
      const inline = tokens[i + 2]!
      if (
        quote.type !== 'blockquote_open' ||
        open.type !== 'paragraph_open' ||
        inline.type !== 'inline'
      )
        continue
      const children = inline.children ?? []
      const first = children[0]
      const marker =
        first?.type === 'text' ? first.content.match(MARKER_RE) : null
      if (!first || !marker) continue

      const kind = marker[1]!.toLowerCase()
      quote.attrJoin('class', `callout callout-${TONES.get(kind) ?? 'info'}`)
      quote.attrSet('data-callout', kind)
      open.attrJoin('class', 'callout-title')
      if (marker[2]) {
        retag(quote, 'callout_open', 'details')
        retag(tokens[closeOf(tokens, i)]!, 'callout_close', 'details')
        retag(open, 'callout_title_open', 'summary')
        retag(tokens[i + 3]!, 'callout_title_close', 'summary')
        if (marker[2] === '+') quote.attrSet('open', '')
      }

      const { title, body } = splitAtBreak(children, state.Token)
      first.content = first.content.slice(marker[0].length)
      if (
        title.every((child) => child.type === 'text' && !child.content.trim())
      )
        first.content = titleOf(kind)

      const lines = inline.content.split('\n')
      inline.children = title
      inline.content = lines[0]!
      if (!body.length) continue

      const start = open.map?.[0]
      const end = open.map?.[1]
      const bodyOpen = new state.Token('paragraph_open', 'p', 1)
      const bodyInline = new state.Token('inline', '', 0)
      const bodyClose = new state.Token('paragraph_close', 'p', -1)
      for (const token of [bodyOpen, bodyInline, bodyClose]) token.block = true
      bodyOpen.level = bodyClose.level = open.level
      bodyInline.level = inline.level
      bodyInline.children = body
      bodyInline.content = lines.slice(1).join('\n')
      if (start !== undefined && end !== undefined) {
        open.map = inline.map = [start, start + 1]
        bodyOpen.map = bodyInline.map = [start + 1, end]
      }
      tokens.splice(i + 4, 0, bodyOpen, bodyInline, bodyClose)
    }
  })
}
