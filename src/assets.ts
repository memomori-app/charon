import { fenceMask } from './source-scan.ts'
import { CharonError } from './errors.ts'
import {
  hasClass,
  openingTag,
  replaceEmptyElements,
  replaceOpeningTags,
  type Rewritten,
} from './html.ts'
import { defaultRenderer, type Renderer } from './parser.ts'
import { BLOB_PATH_ATTR, EMBED_CONTAINER, isFilePath } from './syntax.ts'
import { parseWikiTarget } from './wiki-target.ts'

export const EMBED_IMAGE_CLASS = 'charon-embed-image'
export const EMBED_NOTE_CLASS = 'charon-embed-note'

export type AssetFolder = {
  url: string
  read: (name: string) => string | undefined
  has: (name: string) => boolean
}

const IMAGE_RE = /\.(apng|avif|gif|jpe?g|png|svg|webp)$/i

function checkedName(name: string, shown: string): string {
  const parts = name.split('/')
  if (parts.some((part) => part === '' || part === '.' || part === '..'))
    throw new CharonError(`${shown} is outside the asset folder`)
  return name
}

function joinPath(folder: string, path: string): string {
  const parts = folder ? folder.split('/') : []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (!parts.length)
        throw new CharonError(`${path} is outside the asset folder`)
      parts.pop()
    } else parts.push(part)
  }
  return parts.join('/')
}

function section(note: string, heading: string): string {
  const lines = note.split('\n')
  const fenced = fenceMask(lines)
  const levelAt = (i: number) =>
    fenced[i] ? 0 : (lines[i]!.match(/^(#+)\s/)?.[1]!.length ?? 0)
  const start = lines.findIndex(
    (line, i) => levelAt(i) > 0 && line.replace(/^#+\s*/, '') === heading,
  )
  if (start < 0) return note
  const level = levelAt(start)
  const end = lines.findIndex(
    (_, i) => i > start && levelAt(i) > 0 && levelAt(i) <= level,
  )
  return lines.slice(start, end < 0 ? undefined : end).join('\n')
}

function assetUrl(folder: AssetFolder, path: string): string {
  return `${folder.url}/${path.split('/').map(encodeURIComponent).join('/')}`
}

function imagesBeside(html: string, name: string, folder: AssetFolder): string {
  const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : ''
  return replaceOpeningTags(html, 'img', (_, attributes) => {
    const raw = attributes[BLOB_PATH_ATTR]
    if (raw === undefined || raw.startsWith('/') || !isFilePath(raw))
      return undefined
    const url = assetUrl(folder, joinPath(dir, decodeURIComponent(raw)))
    return openingTag('img', { ...attributes, [BLOB_PATH_ATTR]: url })
  })
}

export type EmbedOptions = { renderer?: Renderer }

export function fillEmbeds(
  html: string,
  folder: AssetFolder,
  { renderer = defaultRenderer }: EmbedOptions = {},
): Promise<Rewritten> {
  const taken = new Set(
    Array.from(html.matchAll(/\sid="([^"]*)"/g), (m) => m[1]!),
  )
  return fillWithin(html, folder, renderer, [], taken)
}

async function fillWithin(
  html: string,
  folder: AssetFolder,
  renderer: Renderer,
  within: string[],
  taken: Set<string>,
): Promise<Rewritten> {
  const broken: string[] = []
  const filled = await replaceEmptyElements(
    html,
    'span|div',
    async ({ tag, attributes }) => {
      const id = attributes['data-file-id']
      if (!hasClass(attributes, EMBED_CONTAINER) || id === undefined)
        return undefined
      const { path, subpath, size } = parseWikiTarget(id)
      const name = checkedName(path, path)
      if (IMAGE_RE.test(name)) {
        if (!folder.has(name)) {
          broken.push(`![[${id}]]`)
          return undefined
        }
        const img = openingTag('img', {
          src: assetUrl(folder, name),
          alt: name,
          ...(size && { width: String(size.width) }),
        })
        return `<${tag} class="${EMBED_IMAGE_CLASS}">${img}</${tag}>`
      }
      const file = name.endsWith('.md') ? name : `${name}.md`
      if (within.includes(file))
        throw new CharonError(
          `![[${id}]] embeds itself: ${[...within, file].join(' → ')}`,
        )
      const note = folder.read(file)
      if (note === undefined) {
        broken.push(`![[${id}]]`)
        return undefined
      }
      const rendered = await renderer.render(
        subpath?.kind === 'heading'
          ? section(note, subpath.headings.at(-1)!)
          : note,
        { takenIds: taken },
      )
      for (const [, id] of rendered.matchAll(/\sid="([^"]*)"/g)) taken.add(id!)
      const inner = await fillWithin(
        imagesBeside(rendered, file, folder),
        folder,
        renderer,
        [...within, file],
        taken,
      )
      broken.push(...inner.broken)
      return `<div class="${EMBED_NOTE_CLASS}">${inner.html}</div>`
    },
  )
  return { html: filled, broken }
}

export type ImageResolver = (path: string) => string | undefined

export function fillImagesWith(
  html: string,
  resolve: ImageResolver,
  missing: (path: string) => string = (path) => `image ${path}`,
): Rewritten {
  const broken: string[] = []
  const filled = replaceOpeningTags(html, 'img', (_, attributes) => {
    const raw = attributes[BLOB_PATH_ATTR]
    if (raw === undefined) return undefined
    const src = resolve(raw)
    if (src === undefined) {
      broken.push(missing(raw))
      return undefined
    }
    const { [BLOB_PATH_ATTR]: _path, ...rest } = attributes
    return openingTag('img', { ...rest, src })
  })
  return { html: filled, broken }
}

export function folderImages(folder: AssetFolder): ImageResolver {
  const prefix = `${folder.url}/`
  return (raw) => {
    if (!raw.startsWith(prefix)) return undefined
    const name = checkedName(decodeURIComponent(raw.slice(prefix.length)), raw)
    return folder.has(name) ? raw : undefined
  }
}

export function fillImages(html: string, folder: AssetFolder): Rewritten {
  const prefix = `${folder.url}/`
  return fillImagesWith(html, folderImages(folder), (path) =>
    path.startsWith(prefix)
      ? `image ${path}`
      : `image ${path} is not under ${prefix}`,
  )
}
