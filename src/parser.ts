import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import type { Containers } from './containers.ts'
import { stripFrontmatter } from './frontmatter.ts'
import {
  createSyntax,
  normalizeNewlines,
  type MarkdownOptions,
  type RenderOptions,
  type SyntaxOptions,
} from './markdown.ts'
import { mathRendering, type Katex } from './math.ts'
import { BLOB_PATH_ATTR, isFilePath } from './syntax.ts'
import { fenceRenderer, type CodeBlock } from './render-code.ts'

export {
  createSyntax,
  type MarkdownOptions,
  type RenderOptions,
  type SyntaxOptions,
}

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

export async function createMarkdown(
  options: MarkdownOptions = {},
): Promise<MarkdownIt> {
  const renderCode = fenceRenderer(options.fences)
  const md = createSyntax(options)
  if (options.math !== false) {
    const katex: Katex = unwrapDefault(await import('katex'))
    mathRendering(md, katex)
  }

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

  return md
}

export type Renderer = {
  render: (source: string, options?: RenderOptions) => Promise<string>
  markdown: () => Promise<MarkdownIt>
  /** The containers it reads, for the steps that find parts of a note. */
  containers?: Containers
}

export function createRenderer(options: MarkdownOptions = {}): Renderer {
  let markdown: Promise<MarkdownIt> | undefined
  const instance = () =>
    (markdown ??= createMarkdown(options).catch((error: unknown) => {
      markdown = undefined
      throw error
    }))
  return {
    markdown: instance,
    containers: options.containers,
    async render(source, renderOptions = {}) {
      const body = stripFrontmatter(normalizeNewlines(source))
      const md = await instance()
      const html = md.render(body, {
        ...renderOptions,
        docId: renderOptions.ids?.footnotes(),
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
