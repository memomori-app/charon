export type WikiSubpath =
  | { kind: 'none' }
  | { kind: 'heading'; headings: string[] }
  | { kind: 'block'; id: string }
  | { kind: 'invalid'; text: string }

export type ImageSize = { width: number; height: number | null }

export type WikiTarget = {
  path: string
  subpath: WikiSubpath
  subpathText: string
  display: string | null
  size: ImageSize | null
}

const BLOCK_ID_RE = /^[A-Za-z0-9-]+$/

const IMAGE_SIZE_RE = /^(\d+)(?:x(\d+))?$/

export function parseImageSize(value: string): ImageSize | null {
  const match = value.trim().match(IMAGE_SIZE_RE)
  if (!match) return null
  return {
    width: Number(match[1]),
    height: match[2] === undefined ? null : Number(match[2]),
  }
}

export function parseSubpath(text: string): WikiSubpath {
  if (text === '') return { kind: 'none' }
  if (text.startsWith('^')) {
    const id = text.slice(1).trim()
    return BLOCK_ID_RE.test(id)
      ? { kind: 'block', id }
      : { kind: 'invalid', text }
  }
  const headings = text
    .split('#')
    .map((part) => part.trim())
    .filter((part) => part !== '')
  return headings.length > 0
    ? { kind: 'heading', headings }
    : { kind: 'invalid', text }
}

export function parseWikiTarget(raw: string): WikiTarget {
  const pipe = raw.indexOf('|')
  const target = (pipe === -1 ? raw : raw.slice(0, pipe)).trim()
  const after = pipe === -1 ? null : raw.slice(pipe + 1)

  const hash = target.indexOf('#')
  const path = (hash === -1 ? target : target.slice(0, hash)).trim()
  const subpathText = hash === -1 ? '' : target.slice(hash + 1).trim()

  return {
    path,
    subpath: parseSubpath(subpathText),
    subpathText,
    display: after === null || after.trim() === '' ? null : after.trim(),
    size: after === null ? null : parseImageSize(after),
  }
}

export function defaultLabel(name: string, target: WikiTarget): string {
  const place =
    target.subpath.kind === 'block'
      ? `^${target.subpath.id}`
      : target.subpathText
  if (target.path === '') return place || name
  return place ? `${name} > ${place}` : name
}

export function refLabel(raw: string): string {
  const target = parseWikiTarget(raw)
  return target.display ?? defaultLabel(linkName(target.path), target)
}

function linkName(path: string): string {
  const base = path.split('/').pop() ?? path
  const dot = base.lastIndexOf('.')
  return dot > 0 ? base.slice(0, dot) : base
}
