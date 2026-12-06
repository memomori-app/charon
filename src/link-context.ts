import type Token from 'markdown-it/lib/token.mjs'

const ANCHOR_OPEN_RE = /^<a[\s>]/i
const ANCHOR_CLOSE_RE = /^<\/a\s*>/i

/**
 * The link each inline token sits in, innermost first: a `link_open` token or
 * the `html_inline` token of a raw `<a>`; null outside every link.
 */
export function enclosingLinks(children: readonly Token[]): (Token | null)[] {
  const open: Token[] = []
  return children.map((child) => {
    const html = child.type === 'html_inline' ? child.content : ''
    if (child.type === 'link_close' || ANCHOR_CLOSE_RE.test(html)) {
      open.pop()
      return open.at(-1) ?? null
    }
    const around = open.at(-1) ?? null
    if (child.type === 'link_open' || ANCHOR_OPEN_RE.test(html))
      open.push(child)
    return around
  })
}
