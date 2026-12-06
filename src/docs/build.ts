import { execFileSync } from 'node:child_process'
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs'
import { basename, join, posix, relative, resolve, sep } from 'node:path'
import type { Template } from '@memomori-app/obol'
import { folderImages } from '../assets.ts'
import type { DiagramOptions } from '../diagrams.ts'
import { CharonError } from '../errors.ts'
import { escapeHtml } from '../escape-html.ts'
import type { Heading } from '../heading-links.ts'
import { extractToc } from '../toc.ts'
import { assetFolder, packagePath } from '../package-files.ts'
import { createRenderer } from '../parser.ts'
import type { Fences } from '../render-code.ts'
import { renderStaticPage } from '../static-page.ts'
import { DEFAULT_LABELS, fillLabel, type Labels } from './labels.ts'
import { loadFonts, ogImage, type OgOptions } from './og.ts'
import {
  brokenLinks,
  llmsIndex,
  markdownOf,
  searchSections,
  sitemapXml,
  swapLinks,
  type Listed,
  type SearchEntry,
  type SearchSection,
} from './outputs.ts'
import {
  contentsHtml,
  fillTemplate,
  markdownLinkHtml,
  navHtml,
  pageTemplate,
  searchHtml,
  searchRouteOf,
  sharedTemplates,
  stepsHtml,
  type TemplateFile,
  updatedHtml,
} from './page.ts'
import {
  fileRouteOf,
  imageRouteOf,
  loadSite,
  markdownRouteOf,
  routeOf,
  type Section,
  type DocPage,
  type Site,
} from './site.ts'

type Target =
  | { kind: 'search' | 'llms' | 'llms-full' | 'sitemap' }
  | { kind: 'markdown' | 'card'; slug: string }
  | { kind: 'own'; path: string }
  | { kind: 'asset'; path: string }

type Index = {
  site: Site
  realDir: string
  pageOfRoute: Map<string, string>
  fileOfRoute: Map<string, Target>
  slugOfPath: Map<string, string>
  slugOfLower: Map<string, string>
  slugsOfName: Map<string, Set<string>>
  files: Set<string>
}

export type DocsFont = { family?: string; stylesheet?: string }

export type DocsOptions = {
  dir: string
  /**
   * A page template, or a folder of them that pages pick from; default:
   * `<dir>/_templates` if it exists, else Charon's own.
   */
  template?: string
  base?: string
  name?: string
  siteUrl?: string
  sections?: Section[]
  /**
   * Images and notes the pages embed, served at `<base>/_assets`; default:
   * `<dir>/_assets`.
   */
  assets?: string
  links?: Record<string, string>
  diagrams?: DiagramOptions
  mathStylesheet?: string
  font?: DocsFont
  og?: true | OgOptions
  icon?: string
  lang?: string
  labels?: Partial<Labels>
  contents?: { minHeadings?: number }
  fences?: Fences
  exclude?: string[]
  updated?: (path: string) => string | undefined
}

export type DocsFile = { type: string; body: string | Uint8Array }

type Rendered = {
  content: string
  contentsInline: string
  contents: string
  headings: Heading[]
  sections: SearchSection[]
  broken: string[]
}

export type Docs = ReturnType<typeof createDocs>

function fontHead({ family, stylesheet }: DocsFont = {}): string {
  const link = stylesheet
    ? `<link rel="stylesheet" href="${escapeHtml(stylesheet)}">`
    : ''
  const style = family
    ? `<style>:root{--charon-docs-font:${family.replaceAll('<', '\\3c ')}}</style>`
    : ''
  return link + style
}

/** The name of Charon's own page template, which every template can call. */
const CHARON = 'charon'

type Templates = {
  /** Where the templates came from: a file, a folder or none. */
  from: 'file' | 'folder' | 'charon'
  /** Page templates by the name a page gives in frontmatter. */
  pages: Map<string, TemplateFile>
  shared: TemplateFile[]
}

/** The files under `dir` but dotfiles, as sorted slash paths. */
function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) =>
      relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'),
    )
    .sort()
}

function loadTemplates(path: string, given: boolean): Templates {
  const charon = {
    name: CHARON,
    text: readFileSync(packagePath('docs-template.html'), 'utf8'),
  }
  const templates: Templates = {
    from: 'charon',
    pages: new Map(),
    shared: [charon],
  }
  if (!existsSync(path)) {
    if (given) throw new CharonError(`no template file or folder ${path}`)
    return templates
  }
  if (!statSync(path).isDirectory()) {
    const name = basename(path)
    templates.from = 'file'
    templates.pages.set('page', { name, text: readFileSync(path, 'utf8') })
    return templates
  }
  templates.from = 'folder'
  for (const name of filesUnder(path).filter((name) =>
    name.endsWith('.html'),
  )) {
    const file = { name, text: readFileSync(join(path, name), 'utf8') }
    if (posix.basename(name).startsWith('_')) templates.shared.push(file)
    else templates.pages.set(name.slice(0, -'.html'.length), file)
  }
  return templates
}

/** The values a page template can print. */
const PLACEHOLDERS = [
  'lang',
  'name',
  'title',
  'documentTitle',
  'description',
  'url',
  'home',
  'base',
  'markdown',
  'markdownLink',
  'image',
  'updated',
  'nav',
  'search',
  'content',
  'contentsInline',
  'contents',
  'footer',
  'head',
  'meta',
  'frontmatter',
] as const

function escapedData(value: unknown): unknown {
  if (typeof value === 'string') return escapeHtml(value)
  if (Array.isArray(value)) return value.map(escapedData)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [key, escapedData(field)]),
    )
  return value
}

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
}

function gitHead(dir: string): string {
  try {
    return git(dir, ['rev-parse', 'HEAD']).trim()
  } catch {
    return ''
  }
}

function gitDates(dir: string): Map<string, string> {
  const dates = new Map<string, string>()
  let top: string
  let log: string
  try {
    top = git(dir, ['rev-parse', '--show-toplevel']).trim()
    log = git(dir, ['log', '--format=%x00%cs', '--name-only', '--', '.'])
  } catch {
    return dates
  }
  let date = ''
  for (const line of log.split('\n')) {
    if (line.startsWith('\0')) date = line.slice(1)
    else if (line) {
      const file = resolve(top, line)
      if (!dates.has(file)) dates.set(file, date)
    }
  }
  return dates
}

const TYPES: Record<string, string> = {
  apng: 'image/apng',
  avif: 'image/avif',
  bmp: 'image/bmp',
  css: 'text/css; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  gif: 'image/gif',
  html: 'text/html; charset=utf-8',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json',
  m4a: 'audio/mp4',
  map: 'application/json',
  md: 'text/markdown; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  oga: 'audio/ogg',
  ogg: 'audio/ogg',
  ogv: 'video/ogg',
  otf: 'font/otf',
  pdf: 'application/pdf',
  png: 'image/png',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  ttf: 'font/ttf',
  txt: 'text/plain; charset=utf-8',
  wasm: 'application/wasm',
  wav: 'audio/wav',
  webm: 'video/webm',
  webmanifest: 'application/manifest+json',
  webp: 'image/webp',
  woff: 'font/woff',
  woff2: 'font/woff2',
  xml: 'application/xml',
  zip: 'application/zip',
}

function typeOf(name: string): string {
  return (
    TYPES[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream'
  )
}

export function createDocs(options: DocsOptions) {
  const base = options.base ?? ''
  const name = options.name ?? 'Docs'
  const siteUrl = options.siteUrl ?? ''
  const links = options.links ?? {}
  const lang = options.lang ?? 'en'
  const labels: Labels = { ...DEFAULT_LABELS, ...options.labels }
  const renderer = createRenderer({ fences: options.fences })
  const templatePath = resolve(
    options.template ?? join(options.dir, '_templates'),
  )
  const assetsDir = resolve(options.assets ?? join(options.dir, '_assets'))
  const sources = [options.assets, options.template].filter(
    (path) => path !== undefined,
  )
  const assets = assetFolder(assetsDir, fileRouteOf(base, '_assets'))
  const inAssets = folderImages(assets)
  const ogOptions = options.og === true ? {} : options.og
  const og = ogOptions && {
    ...ogOptions,
    fonts: loadFonts(ogOptions.fonts),
  }
  let index: Index | undefined
  let templates: Templates | undefined
  let shared: Template | undefined
  const templateSets = new Map<string, { file: string; set: Template }>()
  const rendered = new Map<string, Promise<Rendered>>()
  let dates: { head: string; byFile: Map<string, string> } | undefined
  let datesChecked = false

  const indexOf = (site: Site): Index => {
    const fileOfRoute = new Map<string, Target>([
      [searchRouteOf(base), { kind: 'search' }],
      [fileRouteOf(base, 'llms.txt'), { kind: 'llms' }],
      [fileRouteOf(base, 'llms-full.txt'), { kind: 'llms-full' }],
    ])
    if (siteUrl)
      fileOfRoute.set(fileRouteOf(base, 'sitemap.xml'), { kind: 'sitemap' })
    for (const slug of site.slugs)
      fileOfRoute.set(markdownRouteOf(base, slug), { kind: 'markdown', slug })
    if (og)
      for (const slug of site.slugs)
        fileOfRoute.set(imageRouteOf(base, slug), { kind: 'card', slug })
    for (const path of site.files)
      fileOfRoute.set(fileRouteOf(base, path), { kind: 'own', path })
    for (const path of assetFiles())
      fileOfRoute.set(`${assets.url}/${path}`, { kind: 'asset', path })
    const slugsOfName = new Map<string, Set<string>>()
    const named = (key: string, slug: string) =>
      slugsOfName.set(key, (slugsOfName.get(key) ?? new Set()).add(slug))
    for (const page of site.pages.values()) {
      named(page.slug.split('/').at(-1)!.toLowerCase(), page.slug)
      named(page.title.toLowerCase(), page.slug)
    }
    return {
      site,
      realDir: realpathSync(site.dir),
      pageOfRoute: new Map(
        site.slugs.map((slug) => [routeOf(base, slug), slug]),
      ),
      fileOfRoute,
      slugOfPath: new Map(
        [...site.pages.values()].map((page) => [page.path, page.slug]),
      ),
      slugOfLower: new Map(
        [...site.pages.keys()]
          .reverse()
          .map((slug) => [slug.toLowerCase(), slug]),
      ),
      slugsOfName,
      files: new Set(site.files),
    }
  }

  const assetFiles = (): string[] => {
    if (!existsSync(assetsDir)) {
      if (options.assets !== undefined)
        throw new CharonError(`no folder ${options.assets}`)
      return []
    }
    return filesUnder(assetsDir)
  }

  const current = () =>
    (index ??= indexOf(
      loadSite({
        dir: options.dir,
        base,
        sections: options.sections,
        exclude: [...sources, ...(options.exclude ?? [])],
      }),
    ))
  const pageOf = (slug: string) => current().site.pages.get(slug)!
  const updatedOf = (slug: string) => {
    if (options.updated) return options.updated(pageOf(slug).path)
    const { site, realDir } = current()
    if (!datesChecked) {
      const head = gitHead(site.dir)
      if (dates?.head !== head) dates = { head, byFile: gitDates(site.dir) }
      datesChecked = true
    }
    return dates!.byFile.get(join(realDir, pageOf(slug).path))
  }

  /** The page `[[target]]` names: by slug, else by a name only one page has. */
  const slugOfWiki = (target: string): string | undefined => {
    const { slugOfLower, slugsOfName } = current()
    const wanted = target.replace(/\.md$/, '').toLowerCase()
    const exact = slugOfLower.get(wanted)
    if (exact !== undefined) return exact
    const named = slugsOfName.get(wanted)
    return named?.size === 1 ? [...named][0]! : undefined
  }

  const resolverFor = (slug: string) => {
    const { slugOfPath, files } = current()
    const from = posix.dirname(pageOf(slug).path)
    return {
      image: (raw: string) => {
        const found = inAssets?.(raw)
        if (found !== undefined || raw.startsWith('/')) return found
        const target = posix.normalize(
          posix.join(from, decodeURIComponent(raw)),
        )
        if (target.startsWith('../'))
          throw new CharonError(`image ${raw} is outside the docs folder`)
        return files.has(target)
          ? encodeURI(fileRouteOf(base, target))
          : undefined
      },
      file: (path: string) => {
        const target = path.startsWith('/')
          ? path.slice(1)
          : posix.normalize(posix.join(from, path))
        const found = slugOfPath.get(target)
        return found === undefined ? undefined : routeOf(base, found)
      },
      wiki: (target: string) => {
        const found = slugOfWiki(target)
        return found === undefined ? undefined : routeOf(base, found)
      },
      heading: (target: string, heading: string) => {
        const found = slugOfWiki(target)
        if (found === undefined) return undefined
        const wanted = heading.toLowerCase()
        return extractToc(pageOf(found).body).find(
          (entry) => entry.text.toLowerCase() === wanted,
        )?.id
      },
    }
  }

  const render = (slug: string) => {
    let page = rendered.get(slug)
    if (!page) {
      page = (async () => {
        const doc = pageOf(slug)
        const { image, ...pageLinks } = resolverFor(slug)
        let result
        try {
          result = await renderStaticPage(doc.body, {
            renderer,
            headings: {
              levels: [2, 3],
              anchorLabel: (text) =>
                fillLabel(labels.linkTo, { heading: text }),
            },
            examples: true,
            assets,
            images: image,
            diagrams: options.diagrams ?? true,
            links: pageLinks,
          })
        } catch (error) {
          throw new CharonError(`${doc.path}: ${(error as Error).message}`)
        }
        const { html, searchHtml, headings, broken } = result
        const contents = contentsHtml(
          headings,
          labels,
          options.contents?.minHeadings,
        )
        return {
          content: swapLinks(html, links, 'href="'),
          contentsInline: contents.inline,
          contents: contents.aside,
          headings,
          sections: searchSections(searchHtml),
          broken,
        }
      })()
      rendered.set(slug, page)
    }
    return page
  }

  const listed = (slug: string): Listed => {
    const { title, description } = pageOf(slug)
    return {
      title,
      description,
      url: siteUrl + routeOf(base, slug),
      markdown: siteUrl + markdownRouteOf(base, slug),
      updated: updatedOf(slug),
    }
  }

  const isName = (title: string) => title.toLowerCase() === name.toLowerCase()

  const documentTitle = (title: string) =>
    isName(title) ? title : `${title} — ${name}`

  const metaTags = (
    title: string,
    description: string | undefined,
    route: string,
    slug: string,
  ) => {
    const alt = escapeHtml(documentTitle(title))
    return [
      ...(options.icon
        ? [`<link rel="icon" href="${escapeHtml(options.icon)}">`]
        : []),
      ...(description
        ? [
            `<meta name="description" content="${escapeHtml(description)}">`,
            `<meta property="og:description" content="${escapeHtml(description)}">`,
          ]
        : []),
      '<meta property="og:type" content="website">',
      `<meta property="og:site_name" content="${escapeHtml(name)}">`,
      `<meta property="og:title" content="${escapeHtml(title)}">`,
      ...(siteUrl
        ? [`<meta property="og:url" content="${siteUrl}${route}">`]
        : []),
      ...(og
        ? [
            `<meta property="og:image" content="${siteUrl}${imageRouteOf(base, slug)}">`,
            '<meta property="og:image:width" content="1200">',
            '<meta property="og:image:height" content="630">',
            `<meta property="og:image:alt" content="${alt}">`,
            '<meta name="twitter:card" content="summary_large_image">',
            `<meta name="twitter:image:alt" content="${alt}">`,
          ]
        : ['<meta name="twitter:card" content="summary">']),
    ].join('\n')
  }

  const page = async (route: string): Promise<string | undefined> => {
    const slug = current().pageOfRoute.get(route)
    if (slug === undefined) return undefined
    const doc = pageOf(slug)
    const { content, contentsInline, contents } = await render(slug)
    const math =
      options.mathStylesheet && content.includes('class="katex')
        ? `<link rel="stylesheet" href="${options.mathStylesheet}">`
        : ''
    const values: Record<(typeof PLACEHOLDERS)[number], unknown> = {
      lang: escapeHtml(lang),
      name: escapeHtml(name),
      title: escapeHtml(doc.title),
      documentTitle: escapeHtml(documentTitle(doc.title)),
      description: escapeHtml(doc.description ?? ''),
      url: siteUrl + route,
      home: routeOf(base, ''),
      base,
      markdown: markdownRouteOf(base, slug),
      markdownLink: markdownLinkHtml(markdownRouteOf(base, slug), labels),
      image: og ? siteUrl + imageRouteOf(base, slug) : '',
      updated: updatedHtml(updatedOf(slug), labels, lang),
      nav: navHtml(current().site, slug, labels),
      search: searchHtml(current().site, labels),
      content,
      contentsInline,
      contents,
      footer: stepsHtml(current().site, slug, labels),
      head: fontHead(options.font) + math,
      meta: metaTags(doc.title, doc.description, route, slug),
      frontmatter: escapedData(doc.frontmatter),
    }
    const { file, set } = templateOf(doc)
    try {
      return fillTemplate(set, values)
    } catch (error) {
      if (!(error instanceof CharonError)) throw error
      throw new CharonError(`${doc.path} (${file}): ${error.message}`, {
        cause: error,
      })
    }
  }

  const loaded = () =>
    (templates ??= loadTemplates(templatePath, options.template !== undefined))

  const sharedSet = () =>
    (shared ??= sharedTemplates(loaded().shared, {
      placeholders: PLACEHOLDERS,
    }))

  /** The template set for page template `name`, parsed once. */
  const templateSet = (name: string) => {
    let found = templateSets.get(name)
    if (!found) {
      const page = loaded().pages.get(name)
      found = page
        ? {
            file: page.name,
            set: pageTemplate(page, {
              shared: sharedSet(),
              placeholders: PLACEHOLDERS,
            }),
          }
        : { file: CHARON, set: sharedSet().lookup(CHARON)! }
      templateSets.set(name, found)
    }
    return found
  }

  const templateOf = (doc: DocPage) => {
    const { from, pages } = loaded()
    const name = doc.template?.replace(/\.html$/, '')
    if (name === undefined) return templateSet('page')
    if (from !== 'folder')
      throw new CharonError(
        `${doc.path}: template ${name} needs a template folder` +
          (from === 'file'
            ? `, but ${templatePath} is a file`
            : `; add ${join(options.dir, '_templates')} or set template to a folder`),
      )
    if (!pages.has(name)) {
      const shared = posix.basename(name).startsWith('_')
      const has = [...pages.keys()].join(', ')
      throw new CharonError(
        shared
          ? `${doc.path}: ${name}.html is shared, so a page cannot pick it`
          : `${doc.path}: no template ${name}.html in ${templatePath}` +
              (has ? `; it has ${has}` : ''),
      )
    }
    return templateSet(name)
  }

  /** Problems with the templates, from every page and every template file. */
  const templateProblems = (): string[] => {
    const problems = new Set<string>()
    const tried = (parse: () => unknown) => {
      try {
        parse()
      } catch (error) {
        if (!(error instanceof CharonError)) throw error
        problems.add(error.message)
      }
    }
    for (const slug of current().site.slugs)
      tried(() => templateOf(pageOf(slug)))
    for (const name of loaded().pages.keys()) tried(() => templateSet(name))
    return [...problems]
  }

  const resetTemplates = () => {
    templates = undefined
    shared = undefined
    templateSets.clear()
  }

  const invalidate = () => {
    index = undefined
    resetTemplates()
    rendered.clear()
    datesChecked = false
  }

  const within = (file: string, path: string | undefined) => {
    if (path === undefined) return false
    const at = resolve(path)
    return file === at || file.startsWith(at + sep)
  }

  const searchIndex = async () => {
    const entries: SearchEntry[] = []
    for (const slug of current().site.order) {
      const doc = pageOf(slug)
      for (const { anchor, heading, text } of (await render(slug)).sections)
        entries.push({
          id: entries.length,
          route: routeOf(base, slug) + (anchor ? `#${anchor}` : ''),
          title: doc.title,
          heading,
          text: anchor ? text : `${doc.description ?? ''} ${text}`.trim(),
        })
    }
    return JSON.stringify(entries)
  }

  const fileBody = async (target: Target): Promise<DocsFile> => {
    const { order, sections, dir } = current().site
    const text = (body: string, type = 'text/plain; charset=utf-8') => ({
      type,
      body,
    })
    switch (target.kind) {
      case 'search':
        return text(await searchIndex(), 'application/json')
      case 'llms':
        return text(
          llmsIndex(
            name,
            sections.map(({ title, pages }) => ({
              title,
              pages: pages.map(listed),
            })),
          ),
        )
      case 'llms-full':
        return text(
          order.map((slug) => markdownOf(pageOf(slug), links)).join('\n\n'),
        )
      case 'sitemap':
        return text(sitemapXml(order.map(listed)), 'application/xml')
      case 'markdown':
        return text(
          markdownOf(pageOf(target.slug), links),
          'text/markdown; charset=utf-8',
        )
      case 'card': {
        const { title, description } = pageOf(target.slug)
        return {
          type: 'image/png',
          body: await ogImage(
            {
              name: isName(title) ? '' : name,
              title,
              description: description ?? '',
              address: (siteUrl + routeOf(base, target.slug)).replace(
                /^https?:\/\//,
                '',
              ),
            },
            og!,
          ),
        }
      }
      case 'own':
        return {
          type: typeOf(target.path),
          body: readFileSync(join(dir, target.path)),
        }
      case 'asset':
        return {
          type: typeOf(target.path),
          body: readFileSync(join(assetsDir, target.path)),
        }
    }
  }

  const fileRoutes = () => [...current().fileOfRoute.keys()]

  const file = async (route: string): Promise<DocsFile | undefined> => {
    const target = current().fileOfRoute.get(route)
    return target && fileBody(target)
  }

  const check = async (): Promise<string[]> => {
    const { site, fileOfRoute } = current()
    const contents = new Map<string, string>()
    const problems = templateProblems()
    for (const slug of site.slugs) {
      const { content, contentsInline, broken } = await render(slug)
      contents.set(routeOf(base, slug), contentsInline + content)
      for (const problem of broken)
        problems.push(`${routeOf(base, slug)}: broken ${problem}`)
    }
    return [
      ...problems,
      ...brokenLinks(
        contents,
        base,
        (path) => fileOfRoute.has(path) || fileOfRoute.has(decodeURI(path)),
      ),
    ]
  }

  return {
    site: () => current().site,
    pageRoutes: () => [...current().pageOfRoute.keys()],
    fileRoutes,
    page,
    file,
    check,
    invalidate,
    /** The files and folders the site is built from. */
    inputs: () => [options.dir, ...sources],
    /**
     * Drops what `file` changed, keeping the rendered pages when only a
     * template did. False when the site does not read `file`.
     */
    changed: (file: string): boolean => {
      if (within(file, templatePath)) resetTemplates()
      else if (within(file, options.dir) || within(file, assetsDir))
        invalidate()
      else return false
      return true
    },
  }
}
