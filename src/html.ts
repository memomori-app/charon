import { decodeHTMLAttribute } from 'entities'
import { escapeHtml } from './escape-html.ts'

export { escapeHtml }

const ATTRIBUTES = `(?:"[^"]*"|'[^']*'|[^'">])*`
const ATTRIBUTE_RE =
  /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
const IGNORED = `(?<ignored><!--[\\s\\S]*?-->|<(?<raw>script|style|textarea)\\b${ATTRIBUTES}>[\\s\\S]*?<\\/\\k<raw>\\s*>)`

const outsideIgnored = (pattern: string) =>
  new RegExp(`${IGNORED}|${pattern}`, 'gi')

export type Attributes = Record<string, string>

export type Rewritten = { html: string; broken: string[] }

function attributesOf(text: string): Attributes {
  const attributes: Attributes = {}
  for (const [, name, double, single, bare] of text.matchAll(ATTRIBUTE_RE))
    attributes[name!.toLowerCase()] = decodeHTMLAttribute(
      double ?? single ?? bare ?? '',
    )
  return attributes
}

export function hasClass(attributes: Attributes, name: string): boolean {
  return (attributes.class ?? '').split(/\s+/).includes(name)
}

export function withClass(attributes: Attributes, name: string): Attributes {
  return {
    ...attributes,
    class: attributes.class ? `${attributes.class} ${name}` : name,
  }
}

export type Element = {
  tag: string
  attributes: Attributes
  inner: string
  whole: string
  index: number
}

function find(html: string, tags: string, inner: string): Element[] {
  const re = outsideIgnored(
    `<(?<tag>${tags})\\b(?<attributes>${ATTRIBUTES})>(?<inner>${inner})<\\/\\k<tag>>`,
  )
  return [...html.matchAll(re)].flatMap((match) => {
    const { ignored, tag, attributes, inner } = match.groups!
    if (ignored !== undefined) return []
    return {
      tag: tag!.toLowerCase(),
      attributes: attributesOf(attributes!),
      inner: inner!,
      whole: match[0],
      index: match.index,
    }
  })
}

function splice(
  html: string,
  found: Element[],
  next: (string | undefined)[],
): string {
  let result = ''
  let at = 0
  found.forEach((element, i) => {
    if (next[i] === undefined) return
    result += html.slice(at, element.index) + next[i]
    at = element.index + element.whole.length
  })
  return result + html.slice(at)
}

export function elements(html: string, tags: string): Element[] {
  return find(html, tags, '[\\s\\S]*?')
}

export function replaceElements(
  html: string,
  tags: string,
  replace: (element: Element) => string | undefined,
): string {
  const found = elements(html, tags)
  return splice(html, found, found.map(replace))
}

export async function replaceEmptyElements(
  html: string,
  tags: string,
  replace: (element: Element) => Promise<string | undefined>,
): Promise<string> {
  const found = find(html, tags, '')
  const next: (string | undefined)[] = []
  for (const element of found) next.push(await replace(element))
  return splice(html, found, next)
}

export function replaceOpeningTags(
  html: string,
  tags: string,
  replace: (
    tag: string,
    attributes: Attributes,
    whole: string,
  ) => string | undefined,
): string {
  const re = outsideIgnored(`<(?<tag>${tags})\\b(?<attributes>${ATTRIBUTES})>`)
  return html.replace(re, (whole: string, ...rest) => {
    const { ignored, tag, attributes } = rest.at(-1) as Record<string, string>
    if (ignored !== undefined) return whole
    return (
      replace(tag!.toLowerCase(), attributesOf(attributes!), whole) ?? whole
    )
  })
}

export function openingTag(tag: string, attributes: Attributes): string {
  const text = Object.entries(attributes)
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join('')
  return `<${tag}${text}>`
}

/**
 * Replaces each element `select` picks, with the elements of its own tag
 * nested in it, by what `replace` makes of it.
 */
export function replaceNested(
  html: string,
  tag: string,
  select: (attributes: Attributes) => boolean,
  replace: (element: Element) => string,
): string {
  const tags = outsideIgnored(
    `<(?<slash>/?)${tag}\\b(?<attributes>${ATTRIBUTES})>`,
  )
  let result = ''
  let at = 0
  for (let open = tags.exec(html); open; open = tags.exec(html)) {
    const { ignored, slash, attributes: written } = open.groups!
    if (ignored !== undefined || slash) continue
    const attributes = attributesOf(written!)
    if (!select(attributes)) continue
    let depth = 1
    let close: RegExpExecArray | null = null
    while (depth > 0 && (close = tags.exec(html))) {
      if (close.groups!.ignored !== undefined) continue
      depth += close.groups!.slash ? -1 : 1
    }
    if (!close) break
    const end = close.index + close[0].length
    result +=
      html.slice(at, open.index) +
      replace({
        tag: tag.toLowerCase(),
        attributes,
        inner: html.slice(open.index + open[0].length, close.index),
        whole: html.slice(open.index, end),
        index: open.index,
      })
    at = end
  }
  return result + html.slice(at)
}
