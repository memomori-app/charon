import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { CharonError } from '../errors.ts'
import {
  docsClient,
  themeFont,
  mathStylesheetUrl,
  stylesheet,
  themeFonts,
} from '../package-files.ts'
import { createDocs, type DocsOptions } from './build.ts'
import { themeRouteOf } from './site.ts'
import { writeDocs } from './write.ts'

export const BUILD_USAGE = `Usage: charon build <dir> [options]

Build a docs site from every Markdown file under <dir>.

  -o, --out <dir>         where to write the site; default: site
      --name <text>       site name; default: Docs
      --base <path>       URL path the site lives under, such as /docs
      --site-url <url>    origin for canonical URLs and the sitemap
      --template <file>   your own page template
      --templates <dir>   a folder of page templates that pages pick from
      --assets <dir>      images and notes the pages embed; default: <dir>/assets
      --diagram-font <f>  font family for diagrams
      --og                draw a social card per page, in JetBrains Mono
      --og-font <file>    draw the cards in this TTF, OTF or WOFF font
                          instead; give it twice for a bold title
      --config <file>     JSON with any of the above, plus sections, links,
                          icon, font, lang, labels and contents;
                          default: <dir>/charon.json
  -h, --help              show this help
`

export type BuildConfig = Omit<
  DocsOptions,
  'dir' | 'assets' | 'mathStylesheet' | 'fences' | 'exclude'
> & {
  out?: string
  assets?: string
}

const options = {
  out: { type: 'string', short: 'o' },
  name: { type: 'string' },
  base: { type: 'string' },
  'site-url': { type: 'string' },
  template: { type: 'string' },
  templates: { type: 'string' },
  assets: { type: 'string' },
  'diagram-font': { type: 'string' },
  og: { type: 'boolean' },
  'og-font': { type: 'string', multiple: true },
  config: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} as const

export type BuildRequest = {
  dir: string
  config: BuildConfig
  client: () => string
  exclude?: string[]
}

export async function buildSite({
  dir,
  config,
  client,
  exclude = [],
}: BuildRequest) {
  const base = (config.base ?? '').replace(/\/+$/, '')
  if (base && !base.startsWith('/'))
    throw new CharonError(`--base must start with /, got ${base}`)
  const out = resolve(config.out ?? 'site')
  const assetsDir = resolve(config.assets ?? join(dir, 'assets'))
  const assets = existsSync(assetsDir)
    ? { dir: assetsDir, url: `${base}/assets` }
    : undefined
  if (config.assets && !assets)
    throw new CharonError(`no folder ${config.assets}`)
  const { out: _out, assets: _assets, ...rest } = config
  const docs = createDocs({
    ...rest,
    dir,
    template: config.template && resolve(config.template),
    templates: config.templates && resolve(config.templates),
    base,
    siteUrl: config.siteUrl?.replace(/\/+$/, ''),
    assets,
    mathStylesheet: mathStylesheetUrl(),
    exclude,
  })
  const at = (name: string) => themeRouteOf(base, name).slice(1)
  const pages = await writeDocs(docs, {
    out,
    base,
    assets,
    extras: {
      [at('docs.css')]: stylesheet('docs-site.css'),
      [at('docs.js')]: client(),
      ...Object.fromEntries(
        themeFonts().map((name) => [at(`fonts/${name}`), themeFont(name)]),
      ),
    },
  })
  return { out, pages }
}

export async function buildCommand(
  argv: string[],
  io: { stdout: (text: string) => void; stderr: (text: string) => void },
): Promise<number> {
  let parsed
  try {
    parsed = parseArgs({ args: argv, options, allowPositionals: true })
  } catch (error) {
    io.stderr(`charon: ${(error as Error).message}\n\n${BUILD_USAGE}`)
    return 2
  }
  const { values, positionals } = parsed
  if (values.help) {
    io.stdout(BUILD_USAGE)
    return 0
  }
  if (positionals.length !== 1) {
    io.stderr(`charon: give one folder to build\n\n${BUILD_USAGE}`)
    return 2
  }
  const [dir] = positionals as [string]
  try {
    const configFile = values.config ?? join(dir, 'charon.json')
    if (values.config && !existsSync(configFile))
      throw new CharonError(`no config ${configFile}`)
    const fromFile: BuildConfig = existsSync(configFile)
      ? JSON.parse(readFileSync(configFile, 'utf8'))
      : {}
    for (const key of ['out', 'template', 'templates', 'assets'] as const)
      if (fromFile[key])
        fromFile[key] = resolve(dirname(configFile), fromFile[key])
    for (const font of (fromFile.og !== true && fromFile.og?.fonts) || [])
      if (font.path !== undefined)
        font.path = resolve(dirname(configFile), font.path)
    const config: BuildConfig = {
      ...fromFile,
      ...(values.out !== undefined && { out: values.out }),
      ...(values.name !== undefined && { name: values.name }),
      ...(values.base !== undefined && { base: values.base }),
      ...(values['site-url'] !== undefined && { siteUrl: values['site-url'] }),
      ...(values.template !== undefined && { template: values.template }),
      ...(values.templates !== undefined && { templates: values.templates }),
      ...(values.assets !== undefined && { assets: values.assets }),
      ...(values['diagram-font'] !== undefined && {
        diagrams: { ...fromFile.diagrams, fontFamily: values['diagram-font'] },
      }),
      ...(values.og && !fromFile.og && { og: true }),
      ...(values['og-font'] !== undefined && {
        og: {
          ...(fromFile.og !== true && fromFile.og),
          fonts: values['og-font'].map((path) => ({ path: resolve(path) })),
        },
      }),
    }
    const { out, pages } = await buildSite({
      dir,
      config,
      client: docsClient,
      exclude: [resolve(configFile)],
    })
    io.stderr(
      `charon: built ${pages} page${pages === 1 ? '' : 's'} into ${out}\n`,
    )
    return 0
  } catch (error) {
    io.stderr(`charon: ${(error as Error).message}\n`)
    return 1
  }
}
