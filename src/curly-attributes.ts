import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import attrs from 'markdown-it-attrs'

type CoreRule = Parameters<MarkdownIt['core']['ruler']['push']>[1]
type CoreState = Parameters<CoreRule>[0]

const NEIGHBOUR_BLOCKS = 2

function attrsRule(): CoreRule {
  let rule: CoreRule | undefined
  const capture = {
    core: {
      ruler: {
        before: (_before: string, _name: string, fn: CoreRule) => {
          rule = fn
        },
      },
    },
  }
  attrs(capture as unknown as MarkdownIt)
  if (!rule) throw new Error('markdown-it-attrs registered no core rule')
  return rule
}

function carriesCurly(token: Token): boolean {
  if (token.type === 'fence') return token.info.includes('{')
  if (token.type !== 'inline' || !token.content.includes('{')) return false
  return (token.children ?? []).some(
    (child) => child.type === 'text' && child.content.includes('{'),
  )
}

type Span = { from: number; to: number; curly: boolean }

function topLevelBlocks(tokens: Token[]): Span[] {
  const blocks: Span[] = []
  let depth = 0
  let from = 0
  let curly = false
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!
    depth += token.nesting
    curly ||= carriesCurly(token)
    if (depth === 0) {
      blocks.push({ from, to: i + 1, curly })
      from = i + 1
      curly = false
    }
  }
  if (from < tokens.length) blocks.push({ from, to: tokens.length, curly })
  return blocks
}

function windows(blocks: Span[]): Array<[number, number]> {
  const out: Array<[number, number]> = []
  blocks.forEach((block, k) => {
    if (!block.curly) return
    const from = blocks[Math.max(0, k - NEIGHBOUR_BLOCKS)]!.from
    const to = blocks[Math.min(blocks.length - 1, k + NEIGHBOUR_BLOCKS)]!.to
    const last = out.at(-1)
    if (last && from <= last[1]) last[1] = Math.max(last[1], to)
    else out.push([from, to])
  })
  return out
}

export function curlyAttributes(md: MarkdownIt) {
  const curly = attrsRule()
  md.core.ruler.before('linkify', 'curly_attributes', (state) => {
    const spans = windows(topLevelBlocks(state.tokens))
    if (spans.length === 0) return
    const tokens: Token[] = []
    let at = 0
    for (const [from, to] of spans) {
      tokens.push(...state.tokens.slice(at, from))
      const part = { tokens: state.tokens.slice(from, to) }
      curly(part as CoreState)
      tokens.push(...part.tokens)
      at = to
    }
    tokens.push(...state.tokens.slice(at))
    state.tokens = tokens
  })
}
