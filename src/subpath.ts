import type Token from 'markdown-it/lib/token.mjs'
import { normalizeNewlines, parseNote, type SyntaxOptions } from './markdown.ts'
import { findSection, type LineRange } from './toc.ts'
import type { WikiSubpath } from './wiki-target.ts'

const holdsAnchor = (tokens: readonly Token[], id: string) =>
  tokens.some((token) => token.type === 'block_anchor' && token.meta.id === id)

function openingOf(tokens: readonly Token[], close: number): number {
  let depth = 0
  for (let i = close; i >= 0; i--) {
    depth -= tokens[i]!.nesting
    if (depth === 0) return i
  }
  return -1
}

function blockAbove(tokens: readonly Token[], at: number): Token | undefined {
  let above = at - 1
  while (tokens[above]?.type === 'block_anchor') above--
  if (above < 0 || tokens[above]!.nesting === 1) return undefined
  return tokens[openingOf(tokens, above)]
}

function blockAround(tokens: readonly Token[], inline: number): Token {
  const item = tokens[inline - 2]
  return item?.type === 'list_item_open' ? item : tokens[inline - 1]!
}

/**
 * The lines of the block `^id` marks: the paragraph, heading or list item it
 * ends, or the block above it when it stands on its own line.
 */
export function findBlock(
  source: string,
  id: string,
  options?: SyntaxOptions,
): LineRange | null {
  const tokens = parseNote(source, options)
  const at = tokens.findIndex(
    (token) =>
      holdsAnchor([token], id) || holdsAnchor(token.children ?? [], id),
  )
  if (at < 0) return null
  const block =
    tokens[at]!.type === 'inline'
      ? blockAround(tokens, at)
      : blockAbove(tokens, at)
  return block?.map ? { start: block.map[0], end: block.map[1] - 1 } : null
}

/** The part of a note `[[note#…]]` names; undefined when it has none. */
export function sliceSubpath(
  source: string,
  subpath: WikiSubpath,
  options?: SyntaxOptions,
): string | undefined {
  if (subpath.kind === 'none') return source
  if (subpath.kind === 'invalid') return undefined
  const range =
    subpath.kind === 'heading'
      ? findSection(source, subpath.headings, options)
      : findBlock(source, subpath.id, options)
  if (!range) return undefined
  const lines = normalizeNewlines(source)
    .split('\n')
    .slice(range.start, range.end + 1)
  const indent = lines[0]!.length - lines[0]!.trimStart().length
  return lines
    .map((line) => line.slice(Math.min(indent, line.search(/\S|$/))))
    .join('\n')
    .trimEnd()
}
