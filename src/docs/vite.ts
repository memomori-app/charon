import { extname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ViteDevServer } from 'vite'
import { CharonError } from '../errors.ts'
import { replaceOpeningTags } from '../html.ts'
import { packagePath } from '../package-files.ts'
import { createDocs, type Docs, type DocsOptions } from './build.ts'
import { outputPathOf, themeRouteOf } from './site.ts'

export type DocsPluginOptions = Omit<
  DocsOptions,
  | 'dir'
  | 'template'
  | 'templates'
  | 'base'
  | 'assets'
  | 'mathStylesheet'
  | 'exclude'
> & {
  dir?: string
  route?: string
  template?: string
  templates?: string
  assets?: string
}

const clientEntry = fileURLToPath(
  new URL(`./client-entry${extname(import.meta.url)}`, import.meta.url),
)

const ADDRESS_RELS = new Set(['canonical', 'alternate'])

function addressesAsText(html: string): string {
  return replaceOpeningTags(html, 'link|meta', (tag, attributes, whole) =>
    ADDRESS_RELS.has(attributes.rel ?? '') ||
    attributes.property?.startsWith('og:')
      ? `<${tag} vite-ignore${whole.slice(tag.length + 1)}`
      : undefined,
  )
}

export function docs(options: DocsPluginOptions = {}): Plugin {
  const dir = options.dir ?? 'docs'
  const route = (options.route ?? `/${dir}`).replace(/\/+$/, '')
  if (route && !route.startsWith('/'))
    throw new CharonError(`route must start with /, got ${route}`)
  const theme = {
    [themeRouteOf(route, 'docs.js')]: clientEntry,
    [themeRouteOf(route, 'docs.css')]: packagePath('docs-site.css'),
  }
  let root = process.cwd()
  let docsDir = ''
  let assetsDir = ''
  let templatePath: string | undefined
  let templatesDir: string | undefined
  let built: Docs | undefined
  let routes: { byEntry: Map<string, string>; pages: Set<string> } | undefined

  const start = (at: string, publicDir: string) => {
    root = at
    docsDir = resolve(root, dir)
    templatePath = options.template && resolve(root, options.template)
    templatesDir = options.templates && resolve(root, options.templates)
    assetsDir = resolve(root, options.assets ?? `public/${dir}/assets`)
    const { route: _route, assets: _assets, ...rest } = options
    built = createDocs({
      ...rest,
      og:
        rest.og === true || !rest.og?.fonts
          ? rest.og
          : {
              ...rest.og,
              fonts: rest.og.fonts.map((font) =>
                font.path === undefined
                  ? font
                  : { ...font, path: resolve(root, font.path) },
              ),
            },
      dir: docsDir,
      template: templatePath,
      templates: templatesDir,
      base: route,
      assets: { dir: assetsDir, url: `/${relative(publicDir, assetsDir)}` },
    })
  }
  const docsOf = () => built!
  const entryOf = (page: string) => resolve(root, outputPathOf(page))
  const routesOf = () => {
    if (!routes) {
      const pages = docsOf().pageRoutes()
      routes = {
        byEntry: new Map(pages.map((page) => [entryOf(page), page])),
        pages: new Set(pages),
      }
    }
    return routes
  }
  const routeOfEntry = (id: string) => built && routesOf().byEntry.get(id)

  return {
    name: 'charon-docs',
    enforce: 'pre',
    config(config) {
      const at = config.root ? resolve(config.root) : process.cwd()
      start(at, resolve(at, config.publicDir || 'public'))
      return {
        build: {
          rollupOptions: { input: docsOf().pageRoutes().map(entryOf) },
        },
      }
    },
    resolveId(id) {
      const path = id.split('?')[0]!
      if (path in theme) return theme[path]
      return routeOfEntry(id) === undefined ? null : id
    },
    async load(id) {
      const page = routeOfEntry(id)
      return page === undefined
        ? null
        : addressesAsText((await docsOf().page(page))!)
    },
    async generateBundle() {
      for (const file of docsOf().fileRoutes()) {
        const found = await docsOf().file(file)
        if (found)
          this.emitFile({
            type: 'asset',
            fileName: file.slice(1),
            source: found.body,
          })
      }
      const broken = await docsOf().check()
      if (broken.length) this.error(broken.join('\n'))
    },
    configureServer(server: ViteDevServer) {
      const watched = [
        docsDir,
        assetsDir,
        ...(templatePath ? [templatePath] : []),
        ...(templatesDir ? [templatesDir] : []),
      ]
      server.watcher.add(watched)
      const reload = (file: string) => {
        if (
          file.startsWith(docsDir) ||
          file.startsWith(assetsDir) ||
          file === templatePath ||
          (templatesDir !== undefined && file.startsWith(templatesDir))
        ) {
          docsOf().invalidate()
          routes = undefined
          server.ws.send({ type: 'full-reload' })
        }
      }
      for (const event of ['add', 'change', 'unlink', 'addDir', 'unlinkDir'])
        server.watcher.on(event, reload)
      server.middlewares.use(async (req, res, next) => {
        try {
          const { pathname } = new URL(req.url ?? '/', 'http://site')
          const page = pathname.replace(/(\/index\.html|\/)$/, '') || '/'
          if (routesOf().pages.has(page)) {
            const html = addressesAsText((await docsOf().page(page))!)
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            res.end(
              await server.transformIndexHtml(pathname, html, req.originalUrl),
            )
            return
          }
          const found = await docsOf().file(decodeURIComponent(pathname))
          if (!found) return next()
          res.setHeader('Content-Type', found.type)
          res.end(found.body)
        } catch (error) {
          next(error)
        }
      })
    },
  }
}
