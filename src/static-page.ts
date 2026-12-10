import {
  fillEmbeds,
  fillImagesAsync,
  fillImagesWith,
  type AssetFolder,
  type AsyncAssetFolder,
  type ImageResolver,
} from './assets.ts'
import { diagramDrawer, type DiagramOptions } from './diagrams.ts'
import {
  exampleFrame,
  exampleSource,
  extractExamples,
  insertExamples,
} from './examples.ts'
import {
  linkHeadings,
  type Heading,
  type HeadingOptions,
} from './heading-links.ts'
import { resolveLinks, type LinkResolver } from './links.ts'
import { defaultRenderer, type Renderer } from './parser.ts'

export type StaticPageOptions = {
  headings?: true | HeadingOptions
  examples?: true
  diagrams?: true | DiagramOptions
  assets?: AssetFolder | AsyncAssetFolder
  images?: ImageResolver
  links?: LinkResolver
  renderer?: Renderer
}

export type StaticPage = {
  html: string
  searchHtml: string
  headings: Heading[]
  broken: string[]
}

const settings = <T extends object>(option: true | T): T | undefined =>
  option === true ? undefined : option

export async function renderStaticPage(
  markdown: string,
  options: StaticPageOptions = {},
): Promise<StaticPage> {
  const { assets, images, renderer = defaultRenderer } = options
  const broken: string[] = []
  const draw = options.diagrams
    ? diagramDrawer(settings(options.diagrams))
    : undefined
  const fill = async (html: string) => {
    if (assets) {
      const embedded = await fillEmbeds(html, assets, { renderer })
      broken.push(...embedded.broken)
      html = embedded.html
    }
    if (images || assets) {
      const filled = images
        ? fillImagesWith(html, images)
        : await fillImagesAsync(html, assets!)
      broken.push(...filled.broken)
      html = filled.html
    }
    return draw ? draw(html) : html
  }

  const { markdown: page, examples } = options.examples
    ? extractExamples(markdown)
    : { markdown, examples: [] }
  const rendered = await renderer.render(page)
  const linked = options.headings
    ? linkHeadings(rendered, settings(options.headings))
    : { html: rendered, headings: [] }
  const filled = await fill(linked.html)
  const resolved = options.links
    ? resolveLinks(filled, options.links)
    : { html: filled, broken: [] }
  broken.push(...resolved.broken)
  const html = resolved.html
  const parts: { source: string; output: string }[] = []
  for (const example of examples)
    parts.push({
      source: await renderer.render(exampleSource(example)),
      output: await fill(await renderer.render(example)),
    })
  return {
    html: insertExamples(html, (i) =>
      exampleFrame(parts[i]!.source, parts[i]!.output),
    ),
    searchHtml: insertExamples(html, (i) => parts[i]!.output),
    headings: linked.headings,
    broken,
  }
}
