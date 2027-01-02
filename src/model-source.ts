export type ModelFormat = 'glb' | 'stl' | '3mf' | 'obj' | 'ply'

const STL_HEADER = 84
const STL_TRIANGLE = 50
const OBJ_VERTEX = /^[ \t]*v[ \t]+[-+.\d]/m

const MAX_PLY_HEADER = 1 << 20
const MAX_SEARCH = 2 ** 30
const MAX_UNPACKED = 2 ** 27
const MAX_ZIP_ENTRIES = 10_000
const MAX_PARTS = 100_000

// By content, since an embed or a renamed file may not carry its extension.
export function modelFormat(bytes: Uint8Array): ModelFormat | null {
  const start = latin1(bytes.subarray(0, 512))
  if (start.startsWith('glTF')) return 'glb'
  if (start.startsWith('PK\x03\x04')) return '3mf'
  if (/^ply\s/.test(start)) return 'ply'
  if (isTextStl(start) || isBinaryStl(bytes)) return 'stl'
  return OBJ_VERTEX.test(new TextDecoder().decode(bytes)) ? 'obj' : null
}

// three's STLLoader reads a file as text only with "solid" in this place, and
// otherwise makes room for as many triangles as the file says it has.
function isTextStl(start: string) {
  return /^[\s\x80-\xff]{0,4}solid\b/.test(start)
}

function isBinaryStl(bytes: Uint8Array) {
  if (bytes.byteLength < STL_HEADER) return false
  const triangles = viewOf(bytes).getUint32(STL_HEADER - 4, true)
  const length = STL_HEADER + triangles * STL_TRIANGLE
  return triangles > 0 && length <= bytes.byteLength
}

/**
 * Throws on an STL file that three's STLLoader would read for hours: it
 * searches the rest of the text again for every `solid` or `facet` left open.
 */
export function checkStl(bytes: Uint8Array): void {
  if (!isTextStl(latin1(bytes.subarray(0, 512)))) return
  const solids = latin1(bytes).split('endsolid')
  const unfinished = solids.pop()!
  let search = searchOf(unfinished, 'solid')
  for (const solid of solids)
    search += searchOf(solid.slice(solid.lastIndexOf('endfacet') + 8), 'facet')
  if (search > MAX_SEARCH) throw new Error('The STL file is not closed')
}

function searchOf(text: string, word: string) {
  return (text.split(word).length - 1) * text.length
}

/**
 * Throws on a PLY file with elements that hold nothing: three's PLYLoader
 * counts to their number, however small the file.
 */
export function checkPly(bytes: Uint8Array): void {
  const lines = latin1(bytes.subarray(0, MAX_PLY_HEADER)).split(/[\r\n]+/)
  const end = lines.indexOf('end_header')
  if (end < 0) throw new Error('The PLY file has no end to its header')
  let empty = false
  for (const line of [...lines.slice(0, end), 'element']) {
    const [word, , count] = line.trim().split(/\s+/)
    if (word === 'property') empty = false
    if (word !== 'element') continue
    if (empty) throw new Error('The PLY file lists empty elements')
    empty = parseInt(count) > 0
  }
}

type Unzip = (
  bytes: Uint8Array,
  options: {
    filter: (file: {
      name: string
      size: number
      originalSize: number
    }) => boolean
  },
) => Record<string, Uint8Array>

/**
 * Throws on a 3MF file that unpacks to too much, or that repeats its objects
 * too often. `unzip` is fflate's `unzipSync`.
 */
export function checkThreeMf(bytes: Uint8Array, unzip: Unzip): void {
  let entries = 0
  let unpacked = 0
  const files = unzip(bytes, {
    filter({ name, size, originalSize }) {
      entries += 1
      unpacked += Math.max(size, originalSize)
      if (entries > MAX_ZIP_ENTRIES || unpacked > MAX_UNPACKED)
        throw new Error('The 3MF file unpacks to too much')
      return /^3D\/.*\.model$/.test(name)
    },
  })
  const models = Object.entries(files)
    .sort(([a], [b]) => Number(isRoot(a)) - Number(isRoot(b)))
    .map(([, file]) => new TextDecoder().decode(file))
  countParts(models)
}

const isRoot = (name: string) => name.split('/').length === 2

const MODEL_TAG =
  /<(?:[^\s<>:/]+:)?(object|component|item|base|colorgroup|texture2dgroup)(?=[\s/>])/g
const ATTRIBUTE = /\s+([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y

// Each component is a copy of all an object holds, so a few that hold each
// other can ask for more parts than there is memory. Objects of an earlier
// file come first for three's loader, which reads the main file last.
function countParts(models: string[]) {
  const sizes = new Map<string, number>()
  let parts = 0
  const add = (size: number) => {
    parts += size
    if (parts > MAX_PARTS)
      throw new Error('The 3MF file repeats its objects too often')
  }

  for (const model of models) {
    if (/<!DOCTYPE/i.test(model)) throw new Error('The 3MF file has a DOCTYPE')
    const objects = new Map<string, string[]>()
    const items: string[] = []
    let components: string[] = []
    let paints = 1

    for (const { 0: tag, 1: name, index } of model.matchAll(MODEL_TAG)) {
      if (name === 'object')
        objects.set(idOf(model, index + tag.length, 'id'), (components = []))
      else if (name === 'component')
        components.push(idOf(model, index + tag.length, 'objectid'))
      else if (name === 'item')
        items.push(idOf(model, index + tag.length, 'objectid'))
      else paints += 1
    }

    const done = new Set<string>()
    const open = new Set<string>()
    const build = (id: string): number => {
      const held = objects.get(id)
      if (!held || open.has(id))
        throw new Error('The 3MF file has an object without its parts')
      open.add(id)
      let size = 1 + paints
      for (const component of held)
        size += sizes.get(component) ?? build(component)
      open.delete(id)
      done.add(id)
      sizes.set(id, size)
      add(size)
      return size
    }
    for (const id of objects.keys()) if (!done.has(id)) build(id)
    for (const id of items) add(sizes.get(id) ?? 0)
  }
}

function idOf(model: string, from: number, name: string): string {
  ATTRIBUTE.lastIndex = from
  for (let found; (found = ATTRIBUTE.exec(model)); )
    if (found[1] === name) {
      const id = found[2] ?? found[3]
      if (/^\d+$/.test(id)) return id
      break
    }
  throw new Error('The 3MF file has an object without a number')
}

function latin1(bytes: Uint8Array) {
  return new TextDecoder('latin1').decode(bytes)
}

function viewOf(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}
