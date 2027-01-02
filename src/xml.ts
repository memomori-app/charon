import { decodeXML } from 'entities'

export type XmlElement = {
  name: string
  children: XmlElement[]
  attributes: string
  inner: string
}

const MARKUP =
  /<(?:!--[\s\S]*?-->|!\[CDATA\[[\s\S]*?\]\]>|\?[\s\S]*?\?>|!DOCTYPE[^[>]*(?:\[[\s\S]*?\]\s*)?>|\/([^\s>]+)\s*>|([^\s/>!?][^\s/>]*)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>)/y
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
const WRITTEN = /<!\[CDATA\[([\s\S]*?)\]\]>|<(?:!--[\s\S]*?--|[^>]*)>|[^<]+/g

const decoded = (text: string) => (text.includes('&') ? decodeXML(text) : text)

const localName = (name: string) => name.slice(name.indexOf(':') + 1)

export function readXml(text: string): XmlElement | null {
  const root = { children: [] as XmlElement[] }
  const open: { element: XmlElement; tag: string; from: number }[] = []
  let at = 0
  for (;;) {
    const next = text.indexOf('<', at)
    if (!open.length && text.slice(at, next < 0 ? undefined : next).trim())
      return null
    if (next < 0) break
    MARKUP.lastIndex = next
    const match = MARKUP.exec(text)
    if (!match) return null
    at = MARKUP.lastIndex
    const [, closed, tag, attributes = '', empty] = match
    if (closed !== undefined) {
      const last = open.pop()
      if (last?.tag !== closed) return null
      last.element.inner = text.slice(last.from, next)
    } else if (tag !== undefined) {
      const element = {
        name: localName(tag),
        children: [],
        attributes,
        inner: '',
      }
      const parent = open.at(-1)?.element ?? root
      parent.children.push(element)
      if (!empty) open.push({ element, tag, from: at })
    }
  }
  return !open.length && root.children.length === 1 ? root.children[0]! : null
}

export function attributeOf(
  { attributes }: XmlElement,
  name: string,
): string | null {
  for (const [, key, double, single] of attributes.matchAll(ATTRIBUTE))
    if (key === name) return decoded(double ?? single ?? '')
  return null
}

export const textOf = ({ inner }: XmlElement): string =>
  /[<&]/.test(inner)
    ? inner.replace(WRITTEN, (written, cdata?: string) =>
        written[0] === '<' ? (cdata ?? '') : decoded(written),
      )
    : inner
