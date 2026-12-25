import {
  fillEmbeds,
  fillImages,
  fillImagesWith,
  type AssetFolder,
  type ImageResolver,
} from './assets.ts'
import { diagramDrawer, type DiagramOptions } from './diagrams.ts'
import {
  exampleFrame,
  exampleSlots,
  exampleSource,
  insertExamples,
} from './examples.ts'
import {
  headingText,
  linkHeadings,
  type Heading,
  type HeadingOptions,
} from './heading-links.ts'
import { elements, replaceElements } from './html.ts'
import { idScope, type IdScope } from './ids.ts'
import { linkOwnPlaces, resolveLinks, type LinkResolver } from './links.ts'
import type { RenderOptions } from './markdown.ts'
import { defaultRenderer, type Renderer } from './parser.ts'

export type StaticPageOptions = {
  headings?: true | HeadingOptions
  examples?: true
  diagrams?: true | DiagramOptions
  assets?: AssetFolder
  images?: ImageResolver
  links?: LinkResolver
  renderer?: Renderer
  /** HTML for after the page's own h1, or first when it has none. */
  lead?: (page: Pick<StaticPage, 'h1' | 'headings'>) => string
  /** The ids of the page this one is rendered into. */
  ids?: IdScope
}

export type StaticPage = {
  html: string
  /** The plain text of the page's own first h1. */
  h1?: string
  searchHtml: string
  headings: Heading[]
  broken: string[]
}

function withLead(html: string, lead: string | undefined): string {
  if (!lead) return html
  let placed = false
  const after = replaceElements(html, 'h1', ({ whole }) => {
    if (placed) return undefined
    placed = true
    return `${whole}\n${lead}`
  })
  return placed ? after : `${lead}\n${html}`
}

const settings = <T extends object>(option: true | T): T | undefined =>
  option === true ? undefined : option

export async function renderStaticPage(
  markdown: string,
  options: StaticPageOptions = {},
): Promise<StaticPage> {
  const {
    assets,
    images,
    renderer = defaultRenderer,
    ids = idScope(),
  } = options
  const render = async (source: string, given: RenderOptions = {}) => {
    const html = await renderer.render(source, { ...given, ids })
    ids.takeFrom(html)
    return options.links?.wiki ? linkOwnPlaces(html) : html
  }
  const broken: string[] = []
  const draw = options.diagrams
    ? diagramDrawer(settings(options.diagrams))
    : undefined
  const fill = async (html: string) => {
    if (assets) {
      const embedded = await fillEmbeds(html, assets, { renderer, ids })
      broken.push(...embedded.broken)
      html = embedded.html
    }
    if (images || assets) {
      const filled = images
        ? await fillImagesWith(html, images)
        : await fillImages(html, assets!)
      broken.push(...filled.broken)
      html = filled.html
    }
    return draw ? draw(html) : html
  }

  const slots = exampleSlots()
  const rendered = await render(
    markdown,
    options.examples ? { examples: slots } : {},
  )
  const { html: linked, headings } = linkHeadings(
    rendered,
    options.headings && settings(options.headings),
  )
  const [title] = elements(rendered, 'h1')
  const h1 = title && headingText(title.inner)
  const filled = await fill(
    withLead(
      options.headings ? linked : rendered,
      options.lead?.({ h1, headings }),
    ),
  )
  const resolved = options.links
    ? resolveLinks(filled, options.links)
    : { html: filled, broken: [] }
  broken.push(...resolved.broken)
  const html = resolved.html
  const parts: { source: string; output: string }[] = []
  for (const example of slots.examples)
    parts.push({
      source: await renderer.render(exampleSource(example)),
      output: await fill(await render(example)),
    })
  return {
    html: insertExamples(html, slots, (i) =>
      exampleFrame(parts[i]!.source, parts[i]!.output),
    ),
    searchHtml: insertExamples(html, slots, (i) => parts[i]!.output),
    h1,
    headings,
    broken,
  }
}
