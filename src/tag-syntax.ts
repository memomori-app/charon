import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import { escapeHtml } from './escape-html.ts'
import { enclosingLinks } from './link-context.ts'

export const TAG_CLASS = 'tag'
export const TAG_ATTR = 'data-tag'

const MAX_TAG_BYTES = 128
const encoder = new TextEncoder()
const TAG_BODY = String.raw`[\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*`
const INLINE_TAG_RE = new RegExp(`#(${TAG_BODY})`, 'gu')
const WHOLE_TAG_RE = new RegExp(`^${TAG_BODY}$`, 'u')
const NUMERIC_RE = /^\p{N}+$/u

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
      const links = enclosingLinks(block.children)
      const children: Token[] = []
      for (const [i, child] of block.children.entries()) {
        if (
          child.type !== 'text' ||
          links[i] !== null ||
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
