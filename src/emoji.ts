import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import emojis from 'markdown-it-emoji/lib/data/full.mjs'
import emojiShortcuts from 'markdown-it-emoji/lib/data/shortcuts.mjs'

// markdown-it-emoji's full plugin, without its pattern of all 1,900 names: V8
// took some 40 ms to compile that pattern and its global twin in every
// process, a tenth of a docs build. Its pattern lists the names longest-first
// within a shared prefix, so it finds the leftmost, longest name or shortcut;
// this finds the same one, rejects a shortcut beside a letter as it does, and
// splits the text into the same tokens.

const shortcutNames = new Map<string, string>()
for (const [name, aliases] of Object.entries(emojiShortcuts))
  for (const alias of [aliases].flat()) shortcutNames.set(alias, name)

// Shortcuts by first character, longest first.
const shortcutsAt = new Map<string, string[]>()
for (const alias of shortcutNames.keys()) {
  const list = shortcutsAt.get(alias[0]!) ?? []
  list.push(alias)
  shortcutsAt.set(alias[0]!, list)
}
for (const list of shortcutsAt.values())
  list.sort((a, b) => b.length - a.length)

type Found = { at: number; text: string; name: string; shortcut: boolean }

function matchAt(text: string, at: number): Found | undefined {
  let found: Found | undefined
  if (text[at] === ':') {
    const close = text.indexOf(':', at + 1)
    const name = close < 0 ? '' : text.slice(at + 1, close)
    if (name && Object.hasOwn(emojis, name))
      found = { at, text: `:${name}:`, name, shortcut: false }
  }
  for (const alias of shortcutsAt.get(text[at]!) ?? []) {
    if (found && found.text.length >= alias.length) break
    if (text.startsWith(alias, at)) {
      found = {
        at,
        text: alias,
        name: shortcutNames.get(alias)!,
        shortcut: true,
      }
      break
    }
  }
  return found
}

function matches(text: string): Found[] {
  const out: Found[] = []
  for (let at = 0; at < text.length; ) {
    const found = shortcutsAt.has(text[at]!) ? matchAt(text, at) : undefined
    if (!found) {
      at++
      continue
    }
    out.push(found)
    at += found.text.length
  }
  return out
}

export function quickEmoji(md: MarkdownIt) {
  const ucm = md.utils.lib.ucmicro
  const ZPCc = new RegExp([ucm.Z.source, ucm.P.source, ucm.Cc.source].join('|'))
  const bounded = (char: string | undefined) =>
    char === undefined || ZPCc.test(char)

  function split(text: string, found: Found[], state: { Token: typeof Token }) {
    const nodes: Token[] = []
    let last = 0
    for (const { at, text: match, name, shortcut } of found) {
      if (
        shortcut &&
        (!bounded(text[at - 1]) || !bounded(text[at + match.length]))
      )
        continue
      if (at > last) {
        const token = new state.Token('text', '', 0)
        token.content = text.slice(last, at)
        nodes.push(token)
      }
      const token = new state.Token('emoji', '', 0)
      token.markup = name
      token.content = emojis[name]!
      nodes.push(token)
      last = at + match.length
    }
    if (last < text.length) {
      const token = new state.Token('text', '', 0)
      token.content = text.slice(last)
      nodes.push(token)
    }
    return nodes
  }

  md.renderer.rules.emoji = (tokens, idx) => tokens[idx]!.content

  md.core.ruler.after('linkify', 'emoji', (state) => {
    let autolinkLevel = 0
    for (const block of state.tokens) {
      if (block.type !== 'inline') continue
      let tokens = block.children!
      for (let i = tokens.length - 1; i >= 0; i--) {
        const token = tokens[i]!
        if (
          (token.type === 'link_open' || token.type === 'link_close') &&
          token.info === 'auto'
        )
          autolinkLevel -= token.nesting
        if (token.type !== 'text' || autolinkLevel !== 0) continue
        const found = matches(token.content)
        if (!found.length) continue
        block.children = tokens = [
          ...tokens.slice(0, i),
          ...split(token.content, found, state),
          ...tokens.slice(i + 1),
        ]
      }
    }
  })
}
