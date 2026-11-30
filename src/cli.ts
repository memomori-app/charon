import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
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
  /** True when stdin is a terminal rather than a pipe or a file. */
  stdinIsTerminal?: boolean
  stdout: (text: string) => void
  stderr: (text: string) => void
}

export const USAGE = `Usage: charon [file] [options]
       charon build <dir> [options]   build a docs site; see charon build --help

Render Markdown as HTML. Reads stdin when no file is given.

  -o, --out <file>        write to a file instead of stdout
      --page              wrap the HTML in a page with Charon's styles inlined
      --title <text>      page title; defaults to the frontmatter title, the first
                          heading or the file name; a page with no h1 shows it
      --lang <code>       page language; defaults to the frontmatter lang, then en
      --headings          add anchor links to h2 and h3 headings
      --contents          list the h2 and h3 headings after the h1, when there
                          are at least three h2s
      --contents-label <t>
                          the list's label, which turns on --contents;
                          default: On this page
      --examples          show example fences as source beside output
      --diagrams          draw mermaid blocks as inline SVG
      --diagram-font <f>  font family for diagrams, which turns on --diagrams
      --assets <dir>      fill embeds and images from this folder; other
                          images resolve against the Markdown file's folder
      --assets-url <url>  where the page finds --assets; defaults to <dir>
  -h, --help              show this help
`

const options = {
  out: { type: 'string', short: 'o' },
  page: { type: 'boolean' },
  title: { type: 'string' },
  lang: { type: 'string' },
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

type PageFields = { title?: string; lang?: string; description?: string }

function frontmatterFields(markdown: string): PageFields {
  const raw = parseFrontmatter(markdown)?.raw
  if (raw === undefined) return {}
  let data: Record<string, unknown> | null
  try {
    data = parse(raw) as Record<string, unknown> | null
  } catch {
    return {}
  }
  const text = (key: keyof PageFields) => {
    const value = data?.[key]
    return typeof value === 'string' && value.trim() ? value.trim() : undefined
  }
  return {
    title: text('title'),
    lang: text('lang'),
    description: text('description'),
  }
}

const H1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/

function h1Text(html: string): string | undefined {
  const heading = html.match(H1)?.[1]
  const text = heading
    ?.replace(/<a [^>]*>#<\/a>/g, '')
    .replace(/<[^>]+>/g, '')
    .trim()
  return text || undefined
}

function page(
  html: string,
  {
    title,
    lang,
    description,
  }: Required<Pick<PageFields, 'title' | 'lang'>> & PageFields,
  modules: string[],
): string {
  return [
    '<!doctype html>',
    `<html lang="${escapeHtml(lang)}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    ...(description
      ? [`<meta name="description" content="${escapeHtml(description)}">`]
      : []),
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
  for (const flag of ['title', 'lang'] as const)
    if (values[flag] !== undefined && !values.page) {
      io.stderr(`charon: --${flag} needs --page\n`)
      return 2
    }

  const [file] = positionals
  if (file === undefined && io.stdinIsTerminal) {
    io.stderr(`charon: give a file, or pipe Markdown in\n\n${USAGE}`)
    return 2
  }
  try {
    if (file !== undefined) {
      if (!existsSync(file)) throw new CharonError(`no file ${file}`)
      if (statSync(file).isDirectory())
        throw new CharonError(
          `${file} is a folder; give one file, or build a site with charon build ${file}`,
        )
    }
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
    const fields = frontmatterFields(markdown)
    const named =
      values.title === undefined ? fields.title : values.title.trim()
    if (values.page && named && !H1.test(html))
      html = `<h1>${escapeHtml(named)}</h1>\n${html}`
    if (values.contents || values['contents-label'] !== undefined) {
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
          {
            title: named
              ? escapeHtml(named)
              : (h1Text(html) ??
                escapeHtml(file ? basename(file, extname(file)) : 'Document')),
            lang: values.lang ?? fields.lang ?? 'en',
            description: fields.description,
          },
          modules,
        )
      : `${html}\n`
    if (values.out) {
      mkdirSync(dirname(resolve(values.out)), { recursive: true })
      writeFileSync(values.out, result)
    } else io.stdout(result)
    return 0
  } catch (error) {
    io.stderr(`charon: ${(error as Error).message}\n`)
    return 1
  }
}
