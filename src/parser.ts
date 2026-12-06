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
import { latexDelimiters, mathFences } from './math.ts'
import { tagPlugin } from './tags.ts'
import { stripFrontmatter } from './frontmatter.ts'
import {
  BLOB_PATH_ATTR,
  BLOCK_ANCHOR_CLASS,
  BLOCK_ID_ATTR,
  EMBED_CONTAINER,
  EMBED_INLINE_RE,
  EMBED_LINE_RE,
  isFilePath,
  STANDALONE_BLOCK_ID_RE,
  TRAILING_BLOCK_ID_RE,
  WIKILINK_CLASS,
  WIKILINK_RE,
} from './syntax.ts'
import { fenceRenderer, type CodeBlock, type Fences } from './render-code.ts'
import {
  fenceMask,
  isEscaped,
  splitCodeSpans,
  stripComments,
} from './source-scan.ts'
import { deduplicateId, headingAnchors, slugify } from './toc.ts'
import { refLabel } from './wiki-target.ts'
import { escapeHtml } from './escape-html.ts'

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]+$/

function validateId(id: string | null): string | null {
  return id && YOUTUBE_ID_RE.test(id) ? id : null
}

export function parseYouTubeId(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (
    u.hostname === 'www.youtube.com' ||
    u.hostname === 'youtube.com' ||
    u.hostname === 'm.youtube.com'
  ) {
    if (u.pathname === '/watch') return validateId(u.searchParams.get('v'))
    const embedMatch = u.pathname.match(/^\/embed\/([^/?]+)/)
    if (embedMatch) return validateId(embedMatch[1])
  }
  if (u.hostname === 'youtu.be') {
    const id = u.pathname.slice(1).split('/')[0]
    return validateId(id || null)
  }
  return null
}

function unwrapDefault(mod: unknown): any {
  let value: any = mod
  while (value && typeof value !== 'function' && 'default' in value) {
    value = value.default
  }
  return value
}

function codeBlockOf(token: Token, md: MarkdownIt): CodeBlock {
  const info = md.utils.unescapeAll(token.info).trim()
  const lang = info.split(/\s+/)[0]
  return {
    value: token.content,
    lang: lang || undefined,
    meta: info.slice(lang?.length ?? 0).trim() || undefined,
  }
}

export type MarkdownOptions = { fences?: Fences }

export async function createMarkdown({
  fences,
}: MarkdownOptions = {}): Promise<MarkdownIt> {
  const renderCode = fenceRenderer(fences)
  const katex = unwrapDefault(await import('@vscode/markdown-it-katex'))

  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: false,
  })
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
    .use(katex)
    .use(latexDelimiters)

  const defaultImageRender =
    md.renderer.rules.image ||
    function (tokens, idx, options, _env, self) {
      return self.renderToken(tokens, idx, options)
    }

  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]!
    const src = token.attrGet('src') || ''
    const videoId = parseYouTubeId(src)
    if (videoId) {
      const cssLen = (v: string | null) => {
        const length = v?.trim().match(/^(\d+(?:\.\d+)?)(px|%)?$/)
        return length ? length[1]! + (length[2] ?? 'px') : undefined
      }
      const width = cssLen(token.attrGet('width'))
      const height = cssLen(token.attrGet('height'))
      const style =
        width || height
          ? ` style="${width ? `max-width:${width};` : ''}${height ? `aspect-ratio:auto;height:${height};` : ''}"`
          : ''
      return `<span class="iframe-container"${style}><iframe src="https://www.youtube-nocookie.com/embed/${videoId}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></span>`
    }
    if (isFilePath(src)) {
      const at = token.attrIndex('src')
      token.attrs!.splice(at, 1)
      token.attrSet(BLOB_PATH_ATTR, src)
    }
    return defaultImageRender(tokens, idx, options, env, self)
  }
  md.renderer.rules.hardbreak = () => '<br>'
  md.renderer.rules.s_open = () => '<del>'
  md.renderer.rules.s_close = () => '</del>'
  const codeRule = (tokens: Token[], idx: number) =>
    renderCode(codeBlockOf(tokens[idx]!, md))
  md.renderer.rules.fence = codeRule
  md.renderer.rules.code_block = codeRule

  if (!fences || !Object.hasOwn(fences, 'math')) md.use(mathFences)
  md.use(calloutPlugin)
  md.use(tagPlugin)
  md.use(headingIdPlugin)
  md.use(sourceLinePlugin)
  return md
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

function headingText(inline: Token | undefined): string {
  if (inline?.type !== 'inline') return ''
  if (!inline.children) return inline.content
  return inline.children
    .filter((child) => child.type !== 'html_inline')
    .map((child) => child.content)
    .join('')
}

function headingIdPlugin(md: MarkdownIt) {
  md.core.ruler.push('heading_ids', (state) => {
    const outline: ReadonlyMap<number, string> =
      state.env?.headingAnchors ?? new Map()
    const taken: ReadonlySet<string> = state.env?.takenIds ?? new Set()
    const used = new Set<string>([...taken, ...outline.values()])
    const unique = (id: string) =>
      taken.has(id) ? deduplicateId(id, used) : id
    for (let i = 0; i < state.tokens.length; i++) {
      const token = state.tokens[i]
      if (token.type !== 'heading_open') continue
      const existing = token.attrGet('id')
      if (existing) {
        token.attrSet('id', unique(existing))
        used.add(existing)
        continue
      }
      const authored = token.map ? outline.get(token.map[0]) : undefined
      if (authored) {
        token.attrSet('id', unique(authored))
        continue
      }
      const slug = slugify(headingText(state.tokens[i + 1]))
      if (slug) token.attrSet('id', deduplicateId(slug, used))
    }
    return true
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

function embedContainer(
  raw: string,
  tag: 'div' | 'span',
  lineAttrs = '',
): string {
  return `<${tag} class="${EMBED_CONTAINER}" data-file-id="${escapeHtml(raw)}"${lineAttrs}></${tag}>`
}

function expandRefs(text: string): string {
  if (!text.includes('[[')) return text
  return text
    .replace(
      EMBED_INLINE_RE,
      (match: string, raw: string, offset: number, whole: string) =>
        isEscaped(whole, offset) ? match : embedContainer(raw, 'span'),
    )
    .replace(
      WIKILINK_RE,
      (match: string, raw: string, offset: number, whole: string) =>
        isEscaped(whole, offset)
          ? match
          : `<a class="${WIKILINK_CLASS}" data-link-id="${escapeHtml(raw)}">${escapeHtml(refLabel(raw))}</a>`,
    )
}

export type RenderOptions = {
  sourceLines?: boolean
  /** Ids the surrounding page already uses, which headings must not take. */
  takenIds?: ReadonlySet<string>
}

export function preprocessSource(
  source: string,
  options: RenderOptions = {},
): string {
  const lines = stripComments(source.split('\n'))
  const fenced = fenceMask(lines)

  return lines
    .map((line, i) => {
      if (fenced[i]) return line
      const withAnchors = replaceBlockId(line)

      const embedLine = withAnchors.startsWith('![[')
        ? withAnchors.match(EMBED_LINE_RE)
        : null
      if (embedLine) {
        const lineAttrs = options.sourceLines
          ? ` data-source-line-start="${i}" data-source-line-end="${i}"`
          : ''
        return embedContainer(embedLine[1]!, 'div', lineAttrs)
      }

      return splitCodeSpans(withAnchors)
        .map((segment) =>
          segment.code ? segment.text : expandRefs(segment.text),
        )
        .join('')
    })
    .join('\n')
}

export type Renderer = {
  render: (source: string, options?: RenderOptions) => Promise<string>
  markdown: () => Promise<MarkdownIt>
}

export function createRenderer(options: MarkdownOptions = {}): Renderer {
  let markdown: Promise<MarkdownIt> | undefined
  const instance = () => (markdown ??= createMarkdown(options))
  return {
    markdown: instance,
    async render(source, renderOptions = {}) {
      const body = stripFrontmatter(source)
      const md = await instance()
      const html = md.render(preprocessSource(body, renderOptions), {
        ...renderOptions,
        headingAnchors: headingAnchors(body),
      })
      return html.endsWith('\n') ? html.slice(0, -1) : html
    },
  }
}

export const defaultRenderer = createRenderer()

export function renderToHtml(
  source: string,
  options: RenderOptions = {},
): Promise<string> {
  return defaultRenderer.render(source, options)
}
