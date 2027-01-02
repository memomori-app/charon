import { CharonError } from './errors.ts'
import {
  hasClass,
  openingTag,
  replaceEmptyElements,
  replaceOpeningTags,
  type Rewritten,
} from './html.ts'
import { idScope, type IdScope } from './ids.ts'
import { linkOwnPlaces } from './links.ts'
import { defaultRenderer, type Renderer } from './parser.ts'
import {
  BLOB_PATH_ATTR,
  decodePath,
  EMBED_CONTAINER,
  EMBED_FROM_ATTR,
  isFilePath,
} from './syntax.ts'
import { sliceSubpath } from './subpath.ts'
import { parseWikiTarget } from './wiki-target.ts'

export const EMBED_IMAGE_CLASS = 'charon-embed-image'
export const EMBED_NOTE_CLASS = 'charon-embed-note'

export type AssetFolder = {
  url: string
  read: (name: string) => string | undefined | Promise<string | undefined>
  has: (name: string) => boolean | Promise<boolean>
}

const IMAGE_RE = /\.(apng|avif|gif|hei[cf]|jpe?g|png|svg|webp)$/i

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

function assetUrl(folder: AssetFolder, path: string): string {
  return `${folder.url}/${path.split('/').map(encodeURIComponent).join('/')}`
}

function besideNote(html: string, name: string, folder: AssetFolder): string {
  const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : ''
  return replaceOpeningTags(html, 'img|a', (tag, attributes) => {
    if (tag === 'a') {
      const { href } = attributes
      if (
        href === undefined ||
        !isFilePath(href) ||
        attributes[EMBED_FROM_ATTR] !== undefined
      )
        return undefined
      return openingTag('a', { ...attributes, [EMBED_FROM_ATTR]: name })
    }
    const raw = attributes[BLOB_PATH_ATTR]
    if (raw === undefined || raw.startsWith('/') || !isFilePath(raw))
      return undefined
    const url = assetUrl(folder, joinPath(dir, decodePath(raw)))
    return openingTag('img', { ...attributes, [BLOB_PATH_ATTR]: url })
  })
}

export type EmbedOptions = {
  renderer?: Renderer
  /** The ids of the page; read from `html` when left out. */
  ids?: IdScope
}

export function fillEmbeds(
  html: string,
  folder: AssetFolder,
  { renderer = defaultRenderer, ids }: EmbedOptions = {},
): Promise<Rewritten> {
  if (!ids) {
    ids = idScope()
    ids.footnotes()
    ids.takeFrom(html)
  }
  return fillWithin(html, folder, renderer, [], ids)
}

async function fillWithin(
  html: string,
  folder: AssetFolder,
  renderer: Renderer,
  within: string[],
  ids: IdScope,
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
      if (path === '') {
        broken.push(`![[${id}]]`)
        return undefined
      }
      const name = checkedName(path, path)
      if (IMAGE_RE.test(name)) {
        if (!(await folder.has(name))) {
          broken.push(`![[${id}]]`)
          return undefined
        }
        const img = openingTag('img', {
          src: assetUrl(folder, name),
          alt: name,
          ...(size && { width: String(size.width) }),
          ...(size?.height && {
            style: `aspect-ratio:${size.width}/${size.height};object-fit:contain`,
          }),
        })
        return `<${tag} class="${EMBED_IMAGE_CLASS}">${img}</${tag}>`
      }
      const file = name.endsWith('.md') ? name : `${name}.md`
      if (within.includes(file))
        throw new CharonError(
          `![[${id}]] embeds itself: ${[...within, file].join(' → ')}`,
        )
      const note = await folder.read(file)
      if (note === undefined) {
        broken.push(`![[${id}]]`)
        return undefined
      }
      const part = sliceSubpath(note, subpath, {
        containers: renderer.containers,
      })
      if (part === undefined) {
        broken.push(`![[${id}]]`)
        return undefined
      }
      const rendered = linkOwnPlaces(await renderer.render(part, { ids }))
      ids.takeFrom(rendered)
      const inner = await fillWithin(
        besideNote(rendered, file, folder),
        folder,
        renderer,
        [...within, file],
        ids,
      )
      broken.push(...inner.broken)
      return `<div class="${EMBED_NOTE_CLASS}">${inner.html}</div>`
    },
  )
  return { html: filled, broken }
}

export type ImageResolver = (
  path: string,
) => string | undefined | Promise<string | undefined>

export async function fillImagesWith(
  html: string,
  resolve: ImageResolver,
  missing: (path: string) => string = (path) => `image ${path}`,
): Promise<Rewritten> {
  const resolved = new Map<string, string | undefined>()
  replaceOpeningTags(html, 'img', (_, attributes) => {
    const raw = attributes[BLOB_PATH_ATTR]
    if (raw !== undefined) resolved.set(raw, undefined)
    return undefined
  })
  for (const raw of resolved.keys()) resolved.set(raw, await resolve(raw))
  const broken: string[] = []
  const filled = replaceOpeningTags(html, 'img', (_, attributes) => {
    const raw = attributes[BLOB_PATH_ATTR]
    if (raw === undefined) return undefined
    const src = resolved.get(raw)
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
  return async (raw) => {
    if (!raw.startsWith(prefix)) return undefined
    const name = checkedName(decodePath(raw.slice(prefix.length)), raw)
    return (await folder.has(name)) ? raw : undefined
  }
}

export function fillImages(
  html: string,
  folder: AssetFolder,
): Promise<Rewritten> {
  const prefix = `${folder.url}/`
  return fillImagesWith(html, folderImages(folder), (path) =>
    path.startsWith(prefix)
      ? `image ${path}`
      : `image ${path} is not under ${prefix}`,
  )
}
