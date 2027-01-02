import {
  unknownOptions,
  writtenOptions,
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

/**
 * The options in a note that their containers do not take, such as `cols` in
 * `::: grid cols="2"`, or lack the value they need. They do nothing, so they are often a slip.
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
      const start = text.indexOf(':::')
      const written = writtenOptions(text.slice(start))
      return unknownOptions(
        token.meta as ContainerNode,
        options?.containers,
      ).map((unknown) => {
        const { name, from, to } = written.find(
          ({ name, value }) =>
            name === unknown.option &&
            (!unknown.needsValue || value === undefined),
        )!
        return {
          ...unknown,
          line,
          from: start + from,
          to: start + Math.min(from + name.length, to),
        }
      })
    },
  )
}
