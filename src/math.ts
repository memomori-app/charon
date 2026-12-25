import type MarkdownIt from 'markdown-it'
import type StateInline from 'markdown-it/lib/rules_inline/state_inline.mjs'
import type Token from 'markdown-it/lib/token.mjs'
import { escapeHtml } from './escape-html.ts'

type InlineRule = Parameters<MarkdownIt['inline']['ruler']['before']>[2]
type BlockRule = Parameters<MarkdownIt['block']['ruler']['after']>[2]

const isWordCharacter = (char: string | undefined) =>
  char !== undefined && /^[\w\d]$/u.test(char)

function canOpenDollar(src: string, at: number): boolean {
  const before = src[at - 1]
  return (
    src[at + 1] !== '$' &&
    before !== '$' &&
    before !== '\\' &&
    !isWordCharacter(before)
  )
}

function canCloseDollar(src: string, at: number): boolean {
  return src[at + 1] !== '$' && !isWordCharacter(src[at + 1])
}

function isDoubleDollar(src: string, at: number): boolean {
  const before = src[at - 1]
  return (
    src.startsWith('$$', at) &&
    before !== '$' &&
    before !== '\\' &&
    src[at + 2] !== '$'
  )
}

function unescapedFrom(src: string, from: number, delimiter: string): number {
  for (
    let at = src.indexOf(delimiter, from);
    at >= 0;
    at = src.indexOf(delimiter, at + delimiter.length)
  ) {
    let slashes = 0
    while (src[at - slashes - 1] === '\\') slashes++
    if (slashes % 2 === 0) return at
  }
  return -1
}

function skip(state: StateInline, silent: boolean, text: string, to: number) {
  if (!silent) state.pending += text
  state.pos = to
  return true
}

const inlineDollar: InlineRule = (state, silent) => {
  const { src } = state
  const at = state.pos
  if (src[at] !== '$') return false
  if (!canOpenDollar(src, at)) return skip(state, silent, '$', at + 1)
  const start = at + 1
  const close = unescapedFrom(src.slice(0, state.posMax), start, '$')
  if (close < 0) return skip(state, silent, '$', start)
  if (close === start) return skip(state, silent, '$$', start + 1)
  if (!canCloseDollar(src, close)) return skip(state, silent, '$', start)
  if (!silent) {
    const token = state.push('math_inline', 'math', 0)
    token.markup = '$'
    token.content = src.slice(start, close)
  }
  state.pos = close + 1
  return true
}

const inlineDoubleDollar: InlineRule = (state, silent) => {
  const { src } = state
  const at = state.pos
  if (!src.startsWith('$$', at)) return false
  if (!isDoubleDollar(src, at)) return skip(state, silent, '$$', at + 2)
  const start = at + 2
  const close = unescapedFrom(src.slice(0, state.posMax), start, '$$')
  if (close < 0) return skip(state, silent, '$$', start)
  if (close === start) return skip(state, silent, '$$$$', start + 2)
  if (!isDoubleDollar(src, close)) return skip(state, silent, '$$', start)
  if (!silent) {
    const token = state.push('math_inline_block', 'math', 0)
    token.block = true
    token.markup = '$$'
    token.content = src.slice(start, close)
  }
  state.pos = close + 2
  return true
}

type BlockState = Parameters<BlockRule>[0]

const lineStart = (state: BlockState, line: number) =>
  state.bMarks[line]! + state.tShift[line]!

function findClose(
  state: BlockState,
  startLine: number,
  endLine: number,
): { line: number; at: number } | undefined {
  for (let line = startLine; line < endLine; line++) {
    const opening = line === startLine
    const outside =
      !opening && !state.isEmpty(line) && state.sCount[line]! < state.blkIndent
    if (outside) return undefined
    const from = lineStart(state, line) + (opening ? 2 : 0)
    const text = state.src.slice(from, state.eMarks[line]).trimEnd()
    const at = unescapedFrom(text, 0, '$$')
    if (at >= 0)
      return at === text.length - 2 ? { line, at: from + at } : undefined
  }
  return undefined
}

const blockDoubleDollar: BlockRule = (state, startLine, endLine, silent) => {
  const begin = lineStart(state, startLine)
  if (!state.src.startsWith('$$', begin)) return false
  const close = findClose(state, startLine, endLine)
  if (!close) return false
  if (silent) return true

  const token = state.push('math_block', 'math', 0)
  token.block = true
  if (close.line === startLine) {
    token.content = state.src.slice(begin + 2, close.at)
  } else {
    const first = state.src.slice(begin + 2, state.eMarks[startLine])
    const last = state.src.slice(lineStart(state, close.line), close.at)
    token.content =
      (first.trim() ? `${first}\n` : '') +
      state.getLines(
        startLine + 1,
        close.line,
        state.tShift[startLine]!,
        true,
      ) +
      (last.trim() ? last : '')
  }
  state.line = close.line + 1
  token.map = [startLine, state.line]
  token.markup = '$$'
  return true
}

function closeOf(src: string, from: number, to: number, close: string) {
  for (let i = from; i < to - 1; i++) {
    if (src[i] !== '\\') continue
    if (src[i + 1] === close) return i
    i++
  }
  return -1
}

const inlineParen: InlineRule = (state, silent) => {
  const start = state.pos
  if (state.src[start] !== '\\' || state.src[start + 1] !== '(') return false
  const close = closeOf(state.src, start + 2, state.posMax, ')')
  if (close < 0) return false
  const latex = state.src.slice(start + 2, close)
  if (latex.trim() === '') return false
  if (!silent) {
    const token = state.push('math_inline', 'math', 0)
    token.markup = '\\('
    token.content = latex
  }
  state.pos = close + 2
  return true
}

const blockBracket: BlockRule = (state, startLine, endLine, silent) => {
  const first = state.bMarks[startLine]! + state.tShift[startLine]!
  if (state.sCount[startLine]! - state.blkIndent >= 4) return false
  if (!state.src.startsWith('\\[', first)) return false

  let line = startLine
  let from = first + 2
  for (; line < endLine; line++) {
    if (line > startLine && state.sCount[line]! < state.blkIndent) return false
    const lineEnd = state.eMarks[line]!
    const text = state.src.slice(from, lineEnd).trimEnd()
    const close = closeOf(text, 0, text.length, ']')
    if (close >= 0) {
      if (close !== text.length - 2) return false
      if (silent) return true
      const latex = state.src.slice(first + 2, from + text.length - 2)
      const token = state.push('math_block', 'math', 0)
      token.block = true
      token.markup = '\\['
      token.content = latex
      token.map = [startLine, line + 1]
      state.line = line + 1
      return true
    }
    from = state.bMarks[line + 1]! + state.tShift[line + 1]!
  }
  return false
}

const blockAlternatives = ['paragraph', 'reference', 'blockquote', 'list']

export function mathSyntax(md: MarkdownIt) {
  md.inline.ruler.after('escape', 'math_inline', inlineDollar)
  md.inline.ruler.after('escape', 'math_inline_block', inlineDoubleDollar)
  md.inline.ruler.before('escape', 'math_inline_paren', inlineParen)
  md.block.ruler.after('blockquote', 'math_block', blockDoubleDollar, {
    alt: blockAlternatives,
  })
  md.block.ruler.after('blockquote', 'math_block_bracket', blockBracket, {
    alt: blockAlternatives,
  })
}

export function mathFences(md: MarkdownIt) {
  md.core.ruler.after('block', 'math_fences', (state) => {
    for (const token of state.tokens) {
      if (token.type !== 'fence') continue
      const info = md.utils.unescapeAll(token.info).trim()
      if (info.split(/\s+/)[0] !== 'math') continue
      token.type = 'math_block'
      token.tag = 'math'
    }
  })
}

/** The LaTeX of a math token, as KaTeX draws it. */
export function mathSource(token: Token): string {
  const { content } = token
  return token.type === 'math_inline' &&
    content.length > 2 &&
    content.startsWith('`') &&
    content.endsWith('`')
    ? content.slice(1, -1)
    : content
}

export type Katex = {
  renderToString: (
    latex: string,
    options: { displayMode: boolean; throwOnError?: boolean },
  ) => string
}

const DISPLAY_ENVIRONMENT_RE = /\\begin\{(align|equation|gather|cd|alignat)\}/i

const DRAWN_LENGTH = 2_000_000

export function mathRendering(md: MarkdownIt, katex: Katex) {
  let recent = new Map<string, string>()
  let older = new Map<string, string>()
  let length = 0
  const draw = (latex: string, displayMode: boolean) => {
    const key = `${displayMode}${latex}`
    const kept = recent.get(key)
    if (kept !== undefined) return kept
    const html =
      older.get(key) ??
      katex.renderToString(latex, { displayMode, throwOnError: true })
    if (length > DRAWN_LENGTH) {
      older = recent
      recent = new Map()
      length = 0
    }
    recent.set(key, html)
    length += html.length
    return html
  }
  const block = (latex: string) => {
    try {
      return `<p class="katex-block">${draw(latex, true)}</p>\n`
    } catch (error) {
      return `<p class="katex-block katex-error" title="${escapeHtml(latex)}">${escapeHtml(String(error))}</p>\n`
    }
  }
  md.renderer.rules.math_inline = (tokens, idx) => {
    const latex = mathSource(tokens[idx]!)
    try {
      return draw(latex, DISPLAY_ENVIRONMENT_RE.test(latex))
    } catch (error) {
      return `<span class="katex-error" title="${escapeHtml(latex)}">${escapeHtml(String(error))}</span>`
    }
  }
  md.renderer.rules.math_inline_block = (tokens, idx) =>
    block(tokens[idx]!.content)
  md.renderer.rules.math_block = (tokens, idx) => block(tokens[idx]!.content)
}
