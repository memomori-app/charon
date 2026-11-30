import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { parse } from 'yaml'
import { folderImages } from './assets.ts'
import { CharonError } from './errors.ts'
import { escapeHtml } from './escape-html.ts'
import { buildCommand } from './docs/cli.ts'
import { DEFAULT_LABELS } from './docs/labels.ts'
import { contentsHtml } from './docs/page.ts'
import { parseFrontmatter } from './frontmatter.ts'
import { linkHeadings, type Heading } from './heading-links.ts'
import { assetFolder, mathStylesheetUrl, stylesheet } from './package-files.ts'
import { renderStaticPage, type StaticPageOptions } from './static-page.ts'

export type CliIo = {
  stdin: () => Promise<string>
  stdout: (text: string) => void
  stderr: (text: string) => void
}

export const USAGE = `Usage: charon [file] [options]
       charon build <dir> [options]   build a docs site; see charon build --help

Render Markdown as HTML. Reads stdin when no file is given.

  -o, --out <file>        write to a file instead of stdout
      --page              wrap the HTML in a page with Charon's styles inlined
      --title <text>      page title; defaults to the frontmatter title, the first
                          heading or the file name
      --headings          add anchor links to h2 and h3 headings
      --contents          list the h2 and h3 headings after the h1, when there
                          are at least three h2s
      --contents-label <text>
                          the list's label; default: On this page
      --examples          show example fences as source beside output
      --diagrams          draw mermaid blocks as inline SVG
      --diagram-font <f>  font family for diagrams
      --assets <dir>      fill embeds and images from this folder; other
                          images resolve against the Markdown file's folder
      --assets-url <url>  where the page finds --assets; defaults to <dir>
  -h, --help              show this help
`

const options = {
  out: { type: 'string', short: 'o' },
  page: { type: 'boolean' },
  title: { type: 'string' },
  headings: { type: 'boolean' },
  contents: { type: 'boolean' },
  'contents-label': { type: 'string' },
  examples: { type: 'boolean' },
  diagrams: { type: 'boolean' },
  'diagram-font': { type: 'string' },
  assets: { type: 'string' },
  'assets-url': { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} as const

function frontmatterTitle(markdown: string): string | undefined {
  const raw = parseFrontmatter(markdown)?.raw
  if (raw === undefined) return undefined
  try {
    const title = (parse(raw) as { title?: unknown } | null)?.title
    return typeof title === 'string' && title.trim() ? title.trim() : undefined
  } catch {
    return undefined
  }
}

function titleOf(markdown: string, html: string, file: string | undefined) {
  const named = frontmatterTitle(markdown)
  if (named) return escapeHtml(named)
  const heading = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1]
  const text = heading
    ?.replace(/<a [^>]*>#<\/a>/g, '')
    .replace(/<[^>]+>/g, '')
    .trim()
  return text || escapeHtml(file ? basename(file, extname(file)) : 'Document')
}

function page(html: string, title: string, modules: string[]): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    ...(html.includes('class="katex')
      ? [`<link rel="stylesheet" href="${mathStylesheetUrl()}">`]
      : []),
    `<style>\n:root { color-scheme: light dark; }\nbody { margin: 0; padding: 2rem 1rem; font-family: system-ui, sans-serif; }\nbody > article { max-width: 48rem; margin: 0 auto; }\n${['styles.css', ...modules].map(stylesheet).join('\n')}</style>`,
    '</head>',
    '<body>',
    `<article class="charon">${html}</article>`,
    '</body>',
    '</html>',
    '',
  ].join('\n')
}

function withContents(
  html: string,
  headings: Heading[],
  label: string,
): string {
  const { inline } = contentsHtml(headings, {
    ...DEFAULT_LABELS,
    onThisPage: label,
  })
  if (!inline) return html
  const end = html.indexOf('</h1>')
  if (end < 0) return `${inline}\n${html}`
  const at = end + '</h1>'.length
  return `${html.slice(0, at)}\n${inline}${html.slice(at)}`
}

export async function main(argv: string[], io: CliIo): Promise<number> {
  if (argv[0] === 'build') return buildCommand(argv.slice(1), io)
  let parsed
  try {
    parsed = parseArgs({ args: argv, options, allowPositionals: true })
  } catch (error) {
    io.stderr(`charon: ${(error as Error).message}\n\n${USAGE}`)
    return 2
  }
  const { values, positionals } = parsed
  if (values.help) {
    io.stdout(USAGE)
    return 0
  }
  if (positionals.length > 1) {
    io.stderr(`charon: give at most one file\n\n${USAGE}`)
    return 2
  }
  if (values['assets-url'] !== undefined && values.assets === undefined) {
    io.stderr('charon: --assets-url needs --assets\n')
    return 2
  }
  if (values['contents-label'] !== undefined && !values.contents) {
    io.stderr('charon: --contents-label needs --contents\n')
    return 2
  }

  const [file] = positionals
  try {
    const markdown = file ? readFileSync(file, 'utf8') : await io.stdin()
    const render: StaticPageOptions = {}
    const modules: string[] = []
    if (values.headings) {
      render.headings = true
      modules.push('heading-links.css')
    }
    if (values.examples) {
      render.examples = true
      modules.push('examples.css')
    }
    if (values.diagrams || values['diagram-font'])
      render.diagrams = { fontFamily: values['diagram-font'] }
    if (values.assets !== undefined) {
      const dir = values.assets
      if (!existsSync(dir)) throw new CharonError(`no folder ${dir}`)
      render.assets = assetFolder(
        dir,
        (values['assets-url'] ?? dir).replace(/\/+$/, ''),
      )
      modules.push('assets.css')
    }
    const from = file ? dirname(resolve(file)) : process.cwd()
    const inAssets = render.assets ? folderImages(render.assets) : undefined
    render.images = (raw) => {
      const found = inAssets?.(raw)
      if (found !== undefined || raw.startsWith('/')) return found ?? raw
      return existsSync(join(from, decodeURIComponent(raw))) ? raw : undefined
    }
    const rendered = await renderStaticPage(markdown, render)
    const { broken } = rendered
    if (broken.length)
      throw new CharonError(
        broken.map((problem) => `broken ${problem}`).join('\n'),
      )
    let { html } = rendered
    if (values.contents) {
      html = withContents(
        html,
        render.headings ? rendered.headings : linkHeadings(html).headings,
        values['contents-label'] ?? DEFAULT_LABELS.onThisPage,
      )
      modules.push('contents.css')
    }
    const result = values.page
      ? page(
          html,
          values.title === undefined
            ? titleOf(markdown, html, file)
            : escapeHtml(values.title),
          modules,
        )
      : `${html}\n`
    if (values.out) writeFileSync(values.out, result)
    else io.stdout(result)
    return 0
  } catch (error) {
    io.stderr(`charon: ${(error as Error).message}\n`)
    return 1
  }
}
