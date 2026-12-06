export const EMBED_CONTAINER = 'embed-container'
export const GEOJSON_MAP_CLASS = 'geojson-map'
export const EMBED_LINE_RE = /^!\[\[([^[\]\n]+)\]\]$/
export const EMBED_INLINE_RE = /!\[\[([^[\]\n]+?)\]\]/g
export const BLOB_PATH_ATTR = 'data-blob-path'
export const WIKILINK_CLASS = 'wiki-link'
export const WIKILINK_BROKEN_CLASS = 'wiki-link-broken'
export const WIKILINK_AMBIGUOUS_CLASS = 'wiki-link-ambiguous'
export const BLOCK_ANCHOR_CLASS = 'block-anchor'
export const BLOCK_ID_ATTR = 'data-block-id'
export const TRAILING_BLOCK_ID_RE = /\s\^([A-Za-z0-9-]+)[ \t]*$/
export const STANDALONE_BLOCK_ID_RE = /^[ \t]*\^([A-Za-z0-9-]+)[ \t]*$/
export const CONTENT_CLASS = 'charon'
export const COPY_BUTTON_CLASS = 'copy-button'
export const WIKILINK_RE = /(?<!!)\[\[([^[\]\n]+?)\]\]/g

const RESOLVABLE_SRC_RE = /^([a-z][a-z0-9+.-]*:|\/\/|#)/i

export function isFilePath(src: string): boolean {
  return src !== '' && !RESOLVABLE_SRC_RE.test(src)
}

/** A path from a URL, decoded; as written when it holds a stray `%`. */
export function decodePath(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

export const EMBED_FROM_ATTR = 'data-embed-from'
