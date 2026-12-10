import { utf8FromBase64 } from './base64.ts'
import { CharonError } from './errors.ts'
import { hasClass, replaceEmptyElements } from './html.ts'

export type DiagramOptions = {
  fontFamily?: string
  idPrefix?: string
}

async function loadPele() {
  try {
    return await import('pele/lazy')
  } catch {
    throw new CharonError('diagrams need pele: install it beside Charon')
  }
}

export function diagramDrawer({
  fontFamily,
  idPrefix = 'charon-diagram-',
}: DiagramOptions = {}): (html: string) => Promise<string> {
  let drawn = 0
  let pele: ReturnType<typeof loadPele> | undefined
  const getPele = () =>
    (pele ??= loadPele().catch((error: unknown) => {
      pele = undefined
      throw error
    }))
  return (html) =>
    replaceEmptyElements(html, 'div', async ({ attributes }) => {
      const encoded = attributes['data-content']
      if (!hasClass(attributes, 'mermaid') || encoded === undefined)
        return undefined
      const { renderAsync } = await getPele()
      const { svg } = await renderAsync(utf8FromBase64(encoded), {
        idPrefix: `${idPrefix}${drawn++}`,
        ...(fontFamily ? { fontFamily, fontFamilyMono: fontFamily } : {}),
      })
      return `<div class="mermaid">${svg}</div>`
    })
}
