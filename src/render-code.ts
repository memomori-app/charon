import { highlightTemplate } from '@memomori-app/obol/highlight'
import {
  allLanguages,
  createHighlighter,
  defineLanguage,
  renderNodesToHtml,
  renderTokens,
} from '@tanstack/highlight'
import { base64FromUtf8 } from './base64.ts'
import { escapeHtml } from './escape-html.ts'
import { parseDelimited } from './delimited.ts'
import { COPY_BUTTON_CLASS, GEOJSON_MAP_CLASS } from './syntax.ts'

const copyButton = `<button class="${COPY_BUTTON_CLASS}" type="button" aria-label="Copy code"><svg class="copy-icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path></svg><svg class="check-icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg></button>`

export type CodeBlock = {
  value: string
  lang?: string
  meta?: string
}

export type FenceTools = { highlight: (block: CodeBlock) => string }

export type FenceRenderer = (
  block: CodeBlock,
  tools: FenceTools,
) => string | undefined

export type Fences = Record<string, FenceRenderer | null>

const goTemplate = defineLanguage({
  name: 'go-template',
  aliases: ['gotmpl', 'gohtml', 'tmpl'],
  tokenize: (code, context) =>
    highlightTemplate(code, {
      highlightText: (masked) => context.tokenize(masked, 'html'),
    }),
})

const highlighter = createHighlighter({
  languages: [...allLanguages, goTemplate],
})

const tools: FenceTools = { highlight }

export const defaultFences: Readonly<Record<string, FenceRenderer>> = {
  mermaid: (block) => {
    const content = block.value.trim()
    return content
      ? `<div class="mermaid" data-content="${base64FromUtf8(content)}"></div>`
      : ''
  },
  csv: (block) => renderDelimited(block, ','),
  tsv: (block) => renderDelimited(block, '\t'),
  geojson: (block) => renderMap(block, 'json'),
  gpx: (block) => renderMap(block, 'gpx'),
}

export function fenceRenderer(
  fences: Fences = {},
): (block: CodeBlock) => string {
  const chosen = { ...defaultFences, ...fences }
  return (block) => {
    const custom =
      block.lang !== undefined && Object.hasOwn(chosen, block.lang)
        ? chosen[block.lang]
        : undefined
    return custom?.(block, tools) ?? highlight(block)
  }
}

export const renderCode = fenceRenderer()

export function highlight(node: CodeBlock): string {
  const lang = node.lang ?? 'plaintext'
  const code = renderNodesToHtml(
    renderTokens(highlighter.tokenize(node.value, { lang }).tokens),
  )
  const shown = escapeHtml(lang)
  return `<pre class="tm-code" data-lang="${shown}"><code class="language-${shown}">${code}</code>${copyButton}</pre>`
}

function renderMap(block: CodeBlock, lang: string): string {
  const content = block.value.trim()
  if (!content) return ''
  return `<div class="${GEOJSON_MAP_CLASS}" data-content="${base64FromUtf8(content)}">${highlight({ ...block, lang })}</div>`
}

const NUMBER = /^[-+−]?\p{Sc}?[-+−]?\d[\d,]*(?:\.\d+)?%?$/u

function isNumeric(cells: string[]): boolean {
  const written = cells.map((cell) => cell.trim()).filter(Boolean)
  return written.length > 0 && written.every((cell) => NUMBER.test(cell))
}

function renderDelimited(
  node: CodeBlock,
  delimiter: ',' | '\t',
): string | undefined {
  const [header, ...rows] = parseDelimited(node.value, delimiter)
  if (!header) return undefined
  const width = rows.reduce(
    (max, row) => Math.max(max, row.length),
    header.length,
  )
  const columns = Array.from({ length: width }, (_, column) =>
    isNumeric(rows.map((row) => row[column] ?? ''))
      ? ' style="text-align:right"'
      : '',
  )
  const cells = (row: string[], tag: 'th' | 'td') =>
    columns
      .map(
        (align, column) =>
          `<${tag}${align}>${escapeHtml(row[column] ?? '')}</${tag}>`,
      )
      .join('')
  const body = rows.map((row) => `<tr>${cells(row, 'td')}</tr>`).join('')
  return `<table><thead><tr>${cells(header, 'th')}</tr></thead>${body ? `<tbody>${body}</tbody>` : ''}</table>`
}
