import {
  unknownOptions,
  type ContainerNode,
  type UnknownOption,
} from './containers.ts'
import { normalizeNewlines, parseNote, type SyntaxOptions } from './markdown.ts'

export type UnknownOptionPlace = UnknownOption & {
  line: number
  /** Where its name starts in the line, and where it ends. */
  from: number
  to: number
}

const QUOTED_RE = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g
const VALUE_RE = /=[^\s"'}]+/g

const blank = (text: string) => ' '.repeat(text.length)

/**
 * The options in a note that their containers do not take, such as `cols` in
 * `::: grid {cols=2}`. They do nothing, so they are often a slip.
 */
export function findUnknownOptions(
  source: string,
  options?: SyntaxOptions,
): UnknownOptionPlace[] {
  if (!source.includes(':::')) return []
  const lines = normalizeNewlines(source).split('\n')
  return parseNote(source, { ...options, headingsOnly: true }).flatMap(
    (token) => {
      if (token.type !== 'container_open') return []
      const line = token.map![0]
      const text = lines[line]!
      const start = text.indexOf('{', text.indexOf(':::'))
      const names = text
        .replace(QUOTED_RE, blank)
        .replace(VALUE_RE, blank)
        .toLowerCase()
      return unknownOptions(
        token.meta as ContainerNode,
        options?.containers,
      ).map((unknown) => {
        const name = new RegExp(`(?<![\\w-])${unknown.option}(?![\\w-])`, 'g')
        name.lastIndex = start
        const from = name.exec(names)?.index ?? start
        return { ...unknown, line, from, to: from + unknown.option.length }
      })
    },
  )
}
