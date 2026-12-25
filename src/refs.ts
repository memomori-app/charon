import MarkdownIt from 'markdown-it'
import { escapeHtml } from './escape-html.ts'
import { isEscaped } from './prose.ts'
import {
  BLOCK_ANCHOR_CLASS,
  BLOCK_ID_ATTR,
  EMBED_CONTAINER,
  EMBED_INLINE_RE,
  EMBED_LINE_RE,
  STANDALONE_BLOCK_ID_RE,
  TRAILING_BLOCK_ID_RE,
  WIKILINK_CLASS,
  WIKILINK_RE,
} from './syntax.ts'
import { refLabel } from './wiki-target.ts'

type BlockRule = Parameters<MarkdownIt['block']['ruler']['after']>[2]
type InlineRule = Parameters<MarkdownIt['inline']['ruler']['before']>[2]

const EMBED_AT = new RegExp(EMBED_INLINE_RE.source, 'y')
const WIKILINK_AT = new RegExp(WIKILINK_RE.source, 'y')
const TRAILING_ID_AT = /\^([A-Za-z0-9-]+)[ \t]*(?=\n|$)/y

const embedContainer = (raw: string, tag: 'div' | 'span', attrs = '') =>
  `<${tag} class="${EMBED_CONTAINER}" data-file-id="${escapeHtml(raw)}"${attrs}></${tag}>`

const wikiLinkOpen = (raw: string) =>
  `<a class="${WIKILINK_CLASS}" data-link-id="${escapeHtml(raw)}">`

const anchorAttrs = (id: string): [string, string][] => [
  ['class', BLOCK_ANCHOR_CLASS],
  [BLOCK_ID_ATTR, id],
]

function lineRule(
  pattern: RegExp,
  push: (state: Parameters<BlockRule>[0], found: string) => void,
): BlockRule {
  return (state, startLine, _endLine, silent) => {
    if (state.sCount[startLine]! - state.blkIndent >= 4) return false
    const found = state.src
      .slice(
        state.bMarks[startLine]! + state.tShift[startLine]!,
        state.eMarks[startLine],
      )
      .trimEnd()
      .match(pattern)
    if (!found) return false
    if (silent) return true
    push(state, found[1]!)
    state.tokens.at(-1)!.map = [startLine, startLine + 1]
    state.line = startLine + 1
    return true
  }
}

const embedLine = lineRule(EMBED_LINE_RE, (state, raw) => {
  state.push('embed', 'div', 0).content = raw
})

const blockIdLine = lineRule(STANDALONE_BLOCK_ID_RE, (state, id) => {
  const token = state.push('block_anchor', 'div', 0)
  token.attrs = anchorAttrs(id)
  token.meta = { id }
})

function matchAt(
  state: Parameters<InlineRule>[0],
  pattern: RegExp,
): string | undefined {
  pattern.lastIndex = state.pos
  const found = pattern.exec(state.src)
  if (!found || pattern.lastIndex > state.posMax) return undefined
  state.pos = pattern.lastIndex
  return found[1]
}

const inlineEmbed: InlineRule = (state, silent) => {
  if (state.src[state.pos] !== '!') return false
  const raw = matchAt(state, EMBED_AT)
  if (raw === undefined) return false
  if (!silent)
    state.push('html_inline', '', 0).content = embedContainer(raw, 'span')
  return true
}

const wikiLink: InlineRule = (state, silent) => {
  if (state.src[state.pos] !== '[') return false
  const raw = matchAt(state, WIKILINK_AT)
  if (raw === undefined) return false
  if (!silent) {
    state.push('html_inline', '', 0).content = wikiLinkOpen(raw)
    state.push('text', '', 0).content = refLabel(raw)
    state.push('html_inline', '', 0).content = '</a>'
  }
  return true
}

const trailingBlockId: InlineRule = (state, silent) => {
  const { src, pos } = state
  if (src[pos] !== '^' || !/\s/.test(src[pos - 1] ?? '')) return false
  const id = matchAt(state, TRAILING_ID_AT)
  if (id === undefined) return false
  if (!silent) {
    const token = state.push('block_anchor', 'span', 0)
    token.attrs = anchorAttrs(id)
    token.meta = { id }
  }
  return true
}

const PIPE_IN_REF = '\u{FDD0}'
const REF_RE = new RegExp(EMBED_INLINE_RE.source.replace('!', ''), 'g')

function tableRule(): BlockRule {
  const { ruler } = new MarkdownIt().block
  ruler.enableOnly('table')
  return ruler.getRules('')[0] as BlockRule
}

function refsInTables(md: MarkdownIt) {
  const table = tableRule()
  const guardedOf = new WeakMap<object, string>()
  const guard = (state: Parameters<BlockRule>[0]) => {
    let guarded = guardedOf.get(state)
    if (guarded === undefined) {
      guarded = state.src.replace(REF_RE, (ref) =>
        ref.replace(/(?<!\\)\|/g, PIPE_IN_REF),
      )
      guardedOf.set(state, guarded)
    }
    return guarded
  }
  const cell = (content: string) =>
    content
      .replaceAll(PIPE_IN_REF, '|')
      .replace(TRAILING_BLOCK_ID_RE, (found) => found.replace('^', '\\^'))

  md.block.ruler.at(
    'table',
    (state, startLine, endLine, silent) => {
      const { src } = state
      const from = state.tokens.length
      state.src = guard(state)
      const found = table(state, startLine, endLine, silent)
      state.src = src
      for (const token of state.tokens.slice(from))
        if (token.type === 'inline') token.content = cell(token.content)
      return found
    },
    { alt: ['paragraph', 'reference'] },
  )
}

const TRAILING_ID_RE = /(\s)\^([A-Za-z0-9-]+)[ \t]*(?=\n)/g
const RAW_TEXT_RE = /^\s*<(?:script|style|textarea)\b/i
const HTML_PART_RE = /<!--[\s\S]*?-->|<[a-z/!?][^>]*>|[^<]+|</gi

function expandText(text: string): string {
  const unlessEscaped =
    (html: (raw: string) => string) =>
    (match: string, raw: string, offset: number, whole: string) =>
      isEscaped(whole, offset) ? match : html(raw)
  return text
    .replace(
      TRAILING_ID_RE,
      (_, before: string, id: string) =>
        `${before}<span class="${BLOCK_ANCHOR_CLASS}" ${BLOCK_ID_ATTR}="${id}"></span>`,
    )
    .replace(
      EMBED_INLINE_RE,
      unlessEscaped((raw) => embedContainer(raw, 'span')),
    )
    .replace(
      WIKILINK_RE,
      unlessEscaped(
        (raw) => `${wikiLinkOpen(raw)}${escapeHtml(refLabel(raw))}</a>`,
      ),
    )
}

function refsInHtml(md: MarkdownIt) {
  md.core.ruler.after('block', 'html_refs', (state) => {
    for (const token of state.tokens)
      if (token.type === 'html_block' && !RAW_TEXT_RE.test(token.content))
        token.content = token.content.replace(HTML_PART_RE, (part) =>
          part[0] === '<' ? part : expandText(part),
        )
  })
}

/** Wikilinks, embeds and block ids, wherever the parser finds text. */
export function refPlugin(md: MarkdownIt) {
  const alt = ['paragraph', 'reference', 'blockquote', 'list']
  md.block.ruler.before('html_block', 'embed', embedLine, { alt })
  md.block.ruler.before('html_block', 'block_id', blockIdLine, { alt })
  md.inline.ruler.before('emphasis', 'embed', inlineEmbed)
  md.inline.ruler.before('emphasis', 'wiki_link', wikiLink)
  md.inline.ruler.before('emphasis', 'block_id', trailingBlockId)
  refsInTables(md)
  refsInHtml(md)
  md.renderer.rules.embed = (tokens, idx, _options, _env, self) =>
    `${embedContainer(tokens[idx]!.content, 'div', self.renderAttrs(tokens[idx]!))}\n`
  md.renderer.rules.block_anchor = (tokens, idx, _options, _env, self) => {
    const token = tokens[idx]!
    const html = `<${token.tag}${self.renderAttrs(token)}></${token.tag}>`
    return token.block ? `${html}\n` : html
  }
}
