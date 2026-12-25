import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'

/** The `example` fences of one page, each swapped for a slot in its HTML. */
export type ExampleSlots = { key: string; examples: string[] }

export function exampleSlots(): ExampleSlots {
  return { key: Math.random().toString(36).slice(2), examples: [] }
}

export const slotOf = (key: string, index: number | string) =>
  `<!--charon-example-${key}-${index}-->`

/** Whether `token` is a closed ```example block at the start of its line. */
export function isExample(token: Token, lines: readonly string[]): boolean {
  const { type, map, markup } = token
  if (type !== 'fence' || !map || lines[map[0]] !== `${markup}example`)
    return false
  const last = lines[map[1] - 1]!.trim()
  return (
    markup[0] === '`' &&
    map[1] - map[0] > 1 &&
    last.startsWith(markup) &&
    !last.replaceAll('`', '')
  )
}

export function examplePlugin(md: MarkdownIt) {
  md.core.ruler.after('block', 'examples', (state) => {
    const slots: ExampleSlots | undefined = state.env?.examples
    if (!slots) return
    const lines = state.src.split('\n')
    state.tokens = state.tokens.map((token) => {
      if (!isExample(token, lines)) return token
      const slot = new state.Token('html_block', '', 0)
      slot.map = token.map
      slot.content = `${slotOf(slots.key, slots.examples.length)}\n`
      slots.examples.push(token.content.replace(/\n$/, ''))
      return slot
    })
  })
}
