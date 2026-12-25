import type Token from 'markdown-it/lib/token.mjs'
import { stripComments } from './comments.ts'
import { sharedSyntax } from './markdown.ts'
import { CONTENT_CLASS } from './syntax.ts'

export const EXAMPLE_CLASS = 'charon-example'

const PLACEHOLDER_RE = /<!--charon-example-(\d+)-->/g

export type Example = { start: number; end: number; fence: string }

/** The closed `` ```example `` blocks at the start of their lines. */
export function findExamples(lines: readonly string[]): Example[] {
  const md = sharedSyntax()
  const visible = stripComments(lines.join('\n'), md)
  const shown = visible.split('\n')
  const tokens: Token[] = []
  md.block.parse(visible, md, {}, tokens)
  return tokens.flatMap(({ type, map, markup: fence }) => {
    if (type !== 'fence' || !map || shown[map[0]] !== `${fence}example`)
      return []
    const end = map[1] - 1
    const closed =
      end > map[0] &&
      shown[end]!.trim().startsWith(fence) &&
      !shown[end]!.trim().replaceAll('`', '')
    return closed ? [{ start: map[0], end, fence }] : []
  })
}

export function extractExamples(markdown: string): {
  markdown: string
  examples: string[]
} {
  const lines = markdown.split('\n')
  const examples: string[] = []
  const kept: string[] = []
  let from = 0
  for (const { start, end } of findExamples(lines)) {
    kept.push(...lines.slice(from, start))
    kept.push(`<!--charon-example-${examples.length}-->`)
    examples.push(lines.slice(start + 1, end).join('\n'))
    from = end + 1
  }
  kept.push(...lines.slice(from))
  return { markdown: kept.join('\n'), examples }
}

export function exampleSource(example: string): string {
  const longest = Math.max(
    2,
    ...[...example.matchAll(/`+/g)].map((run) => run[0].length),
  )
  const fence = '`'.repeat(longest + 1)
  return `${fence}md\n${example}\n${fence}`
}

export function exampleFrame(source: string, output: string): string {
  return [
    `<div class="${EXAMPLE_CLASS}">`,
    `<div class="${CONTENT_CLASS} ${EXAMPLE_CLASS}-source">${source}</div>`,
    `<div class="${CONTENT_CLASS} ${EXAMPLE_CLASS}-output">${output}</div>`,
    '</div>',
  ].join('')
}

export function insertExamples(
  html: string,
  fill: (index: number) => string,
): string {
  return html.replace(PLACEHOLDER_RE, (_, index: string) => fill(Number(index)))
}
