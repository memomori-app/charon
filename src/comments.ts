import type MarkdownIt from 'markdown-it'
import { isEscaped, proseIn } from './prose.ts'

type Marker = { line: number; at: number }
type Comment = { open: Marker; close: Marker }

const OPENS_BLOCK_RE = /`{3}|~{3}|\$\$|\\\[|^[ >]*(?: {4}|\t)/

function commentsFrom(
  lines: readonly string[],
  first: number,
  md: MarkdownIt,
): Comment[] {
  const segments = proseIn(lines, md)
  const markers: Marker[] = []
  for (const { line, from, text } of segments) {
    if (line < first) continue
    for (
      let found = text.indexOf('%%');
      found >= 0;
      found = text.indexOf('%%', found + 2)
    )
      if (!isEscaped(text, found)) markers.push({ line, at: from + found })
  }
  const comments: Comment[] = []
  for (let i = 0; i + 1 < markers.length; i += 2)
    comments.push({ open: markers[i]!, close: markers[i + 1]! })
  return comments
}

function remove(lines: string[], { open, close }: Comment) {
  const before = lines[open.line]!.slice(0, open.at)
  const after = lines[close.line]!.slice(close.at + 2)
  if (open.line === close.line) {
    lines[open.line] = before + after
    return
  }
  lines[open.line] = before
  lines.fill('', open.line + 1, close.line)
  lines[close.line] = after
}

/** Whether the blocks around a comment may be others once it is gone. */
function mayMoveBlocks(
  lines: readonly string[],
  { open, close }: Comment,
): boolean {
  const before = lines[open.line]!.slice(0, open.at)
  const after = lines[close.line]!.slice(close.at + 2)
  if (open.line === close.line) return OPENS_BLOCK_RE.test(before + after)
  if (OPENS_BLOCK_RE.test(before) || OPENS_BLOCK_RE.test(after)) return true
  let next = close.line + 1
  while (next < lines.length && !lines[next]!.trim()) next++
  return /^[ \t>]/.test(lines[next] ?? '')
}

/** The note without its `%% comments %%`, each line still on its line. */
export function stripComments(source: string, md: MarkdownIt): string {
  if (!source.includes('%%')) return source
  const lines = source.split('\n')
  let first: number | undefined = 0
  while (first !== undefined) {
    const comments = commentsFrom(lines, first, md)
    const moving = comments.findIndex((comment) =>
      mayMoveBlocks(lines, comment),
    )
    const known = moving < 0 ? comments : comments.slice(0, moving + 1)
    for (const comment of [...known].reverse()) remove(lines, comment)
    first = moving < 0 ? undefined : comments[moving]!.close.line
  }
  return lines.join('\n')
}

export function commentPlugin(md: MarkdownIt) {
  md.core.ruler.after('normalize', 'comments', (state) => {
    if (!state.inlineMode) state.src = stripComments(state.src, md)
  })
}
