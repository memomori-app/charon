import type MarkdownIt from 'markdown-it'

type InlineRule = Parameters<MarkdownIt['inline']['ruler']['before']>[2]
type BlockRule = Parameters<MarkdownIt['block']['ruler']['after']>[2]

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

export function latexDelimiters(md: MarkdownIt) {
  md.inline.ruler.before('escape', 'math_inline_paren', inlineParen)
  md.block.ruler.after('blockquote', 'math_block_bracket', blockBracket, {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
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
