/// <reference path="./markdown-it-plugins.d.ts" />

import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import emojis from 'markdown-it-emoji/lib/data/full.mjs'
import emojiShortcuts from 'markdown-it-emoji/lib/data/shortcuts.mjs'
import { enclosingLinks } from './link-context.ts'

// markdown-it-emoji's full plugin compiles a pattern of all 1,900 names, some 40 ms in every
// process. This finds the same names and shortcuts without it.

const shortcutNames = new Map<string, string>()
for (const [name, aliases] of Object.entries(emojiShortcuts))
  for (const alias of [aliases].flat()) shortcutNames.set(alias, name)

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
    for (const block of state.tokens) {
      if (block.type !== 'inline') continue
      const tokens = block.children!
      const links = enclosingLinks(tokens)
      const children: Token[] = []
      tokens.forEach((token, i) => {
        const found =
          token.type === 'text' && links[i]?.info !== 'auto'
            ? matches(token.content)
            : []
        if (found.length) children.push(...split(token.content, found, state))
        else children.push(token)
      })
      block.children = children
    }
  })
}
