import MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import sub from 'markdown-it-sub'
import sup from 'markdown-it-sup'
import footnote from 'markdown-it-footnote'
import deflist from 'markdown-it-deflist'
import abbr from 'markdown-it-abbr'
import ins from 'markdown-it-ins'
import mark from 'markdown-it-mark'
import taskLists from 'markdown-it-task-lists'
import { calloutPlugin } from './callouts.ts'
import { curlyAttributes } from './curly-attributes.ts'
import { quickEmoji } from './emoji.ts'
import { escapeHtml } from './escape-html.ts'
import { stripFrontmatter } from './frontmatter.ts'
import { headingIdPlugin } from './headings.ts'
import { mathFences, mathSyntax } from './math.ts'
import type { Fences } from './render-code.ts'
import {
  fenceMask,
  isEscaped,
  splitCodeSpans,
  stripComments,
} from './source-scan.ts'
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
import { tagPlugin } from './tag-syntax.ts'
import { refLabel } from './wiki-target.ts'

type BlockRule = Parameters<MarkdownIt['block']['ruler']['after']>[2]

export type MarkdownOptions = { fences?: Fences; math?: boolean }

export type RenderOptions = {
  sourceLines?: boolean
  /** Ids the surrounding page already uses, which headings must not take. */
  takenIds?: ReadonlySet<string>
}

const wrappedTokenTypes = ['fence', 'code_block', 'html_block', 'math_block']

function sourceLinePlugin(md: MarkdownIt) {
  md.core.ruler.push('source_line', (state) => {
    if (!state.env?.sourceLines) return
    const tokens: typeof state.tokens = []
    for (const token of state.tokens) {
      if (!token.map) {
        tokens.push(token)
        continue
      }
      const [start, mapEnd] = token.map
      const end = mapEnd - 1
      if (token.nesting >= 0 && !wrappedTokenTypes.includes(token.type)) {
        token.attrSet('data-source-line-start', String(start))
        token.attrSet('data-source-line-end', String(end))
        tokens.push(token)
      } else if (wrappedTokenTypes.includes(token.type)) {
        const open = new state.Token('html_block', '', 0)
        open.content = `<div data-source-line-start="${start}" data-source-line-end="${end}">\n`
        const close = new state.Token('html_block', '', 0)
        close.content = '</div>\n'
        tokens.push(open, token, close)
      } else {
        tokens.push(token)
      }
    }
    state.tokens = tokens
  })
}

function embedContainer(raw: string, tag: 'div' | 'span', attrs = ''): string {
  return `<${tag} class="${EMBED_CONTAINER}" data-file-id="${escapeHtml(raw)}"${attrs}></${tag}>`
}

const embedLine: BlockRule = (state, startLine, _endLine, silent) => {
  const start = state.bMarks[startLine]! + state.tShift[startLine]!
  if (start > 0 && state.src[start - 1] !== '\n') return false
  const found = state.src
    .slice(start, state.eMarks[startLine])
    .match(EMBED_LINE_RE)
  if (!found) return false
  if (silent) return true
  const token = state.push('embed', 'div', 0)
  token.content = found[1]!
  token.map = [startLine, startLine + 1]
  state.line = startLine + 1
  return true
}

function embedPlugin(md: MarkdownIt) {
  md.block.ruler.before('html_block', 'embed', embedLine, {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
  })
  md.renderer.rules.embed = (tokens, idx, _options, _env, self) =>
    `${embedContainer(tokens[idx]!.content, 'div', self.renderAttrs(tokens[idx]!))}\n`
}

/**
 * The Markdown parser without its renderers' heavy parts: every rule that
 * decides what the text is, so a heading, tag or embed found here is the one
 * the page shows. `createMarkdown` adds the KaTeX drawing.
 */
export function createSyntax({
  fences,
  math = true,
}: MarkdownOptions = {}): MarkdownIt {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: false })
    .use(sub)
    .use(sup)
    .use(footnote)
    .use(deflist)
    .use(abbr)
    .use(quickEmoji)
    .use(ins)
    .use(mark)
    .use(taskLists)
    .use(curlyAttributes)
  if (math) md.use(mathSyntax)
  md.use(embedPlugin)
  if (math && (!fences || !Object.hasOwn(fences, 'math'))) md.use(mathFences)
  return md
    .use(calloutPlugin)
    .use(tagPlugin)
    .use(headingIdPlugin)
    .use(sourceLinePlugin)
    .use(headingsOnlyPlugin)
}

function headingsOnlyPlugin(md: MarkdownIt) {
  md.core.ruler.after('block', 'headings_only', (state) => {
    if (!state.env?.headingsOnly) return
    state.tokens = state.tokens.filter(
      (token, i, all) =>
        token.type !== 'inline' ||
        all[i - 1]?.type === 'heading_open' ||
        token.content.includes('[^'),
    )
  })
}

function blockAnchor(id: string, tag: 'span' | 'div'): string {
  return `<${tag} class="${BLOCK_ANCHOR_CLASS}" ${BLOCK_ID_ATTR}="${escapeHtml(id)}"></${tag}>`
}

function replaceBlockId(line: string): string {
  if (!line.includes('^')) return line
  const standalone = line.match(STANDALONE_BLOCK_ID_RE)
  if (standalone) return blockAnchor(standalone[1]!, 'div')
  return line.replace(
    TRAILING_BLOCK_ID_RE,
    (_match, id: string) => ` ${blockAnchor(id, 'span')}`,
  )
}

const inTable = (html: string) => html.replaceAll('|', '&#124;')

function expandRefs(text: string): string {
  if (!text.includes('[[')) return text
  return text
    .replace(
      EMBED_INLINE_RE,
      (match: string, raw: string, offset: number, whole: string) =>
        isEscaped(whole, offset) ? match : inTable(embedContainer(raw, 'span')),
    )
    .replace(
      WIKILINK_RE,
      (match: string, raw: string, offset: number, whole: string) =>
        isEscaped(whole, offset)
          ? match
          : inTable(
              `<a class="${WIKILINK_CLASS}" data-link-id="${escapeHtml(raw)}">${escapeHtml(refLabel(raw))}</a>`,
            ),
    )
}

export function normalizeNewlines(source: string): string {
  return source.replace(/\r\n?/g, '\n')
}

function codeBlockMask(lines: readonly string[], fenced: boolean[]): boolean[] {
  if (
    !lines.some((line, i) => !fenced[i] && /^(?:[ >]* {4}|[ >]*\t)/.test(line))
  )
    return fenced
  shared ??= createSyntax()
  const tokens: Token[] = []
  shared.block.parse(lines.join('\n'), shared, {}, tokens)
  const masked = [...fenced]
  for (const token of tokens) {
    if (token.type !== 'code_block' || !token.map) continue
    for (let i = token.map[0]; i < token.map[1] && i < masked.length; i++)
      masked[i] = true
  }
  return masked
}

/**
 * The note as markdown-it reads it: comments gone, block ids, wikilinks and
 * inline embeds as HTML. Each line stays on its line.
 */
export function preprocessSource(source: string): string {
  const lines = stripComments(normalizeNewlines(source).split('\n'))
  const masked = codeBlockMask(lines, fenceMask(lines))

  return lines
    .map((line, i) => {
      if (masked[i]) return line
      const withAnchors = replaceBlockId(line)
      if (EMBED_LINE_RE.test(withAnchors)) return withAnchors
      return splitCodeSpans(withAnchors)
        .map((segment) =>
          segment.code ? segment.text : expandRefs(segment.text),
        )
        .join('')
    })
    .join('\n')
}

let shared: MarkdownIt | undefined

/** The block tokens of a note, frontmatter aside, as the renderer sees them. */
export function parseNote(
  source: string,
  { headingsOnly = false } = {},
): Token[] {
  shared ??= createSyntax()
  return shared.parse(
    preprocessSource(stripFrontmatter(normalizeNewlines(source))),
    { headingsOnly },
  )
}
