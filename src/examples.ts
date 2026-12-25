import type Token from 'markdown-it/lib/token.mjs'
import { stripComments } from './comments.ts'
import { isExample, slotOf, type ExampleSlots } from './example-syntax.ts'
import { sharedSyntax } from './markdown.ts'
import { CONTENT_CLASS } from './syntax.ts'

export { exampleSlots, type ExampleSlots } from './example-syntax.ts'

export const EXAMPLE_CLASS = 'charon-example'

export type Example = { start: number; end: number; fence: string }

/** The closed `` ```example `` blocks at the start of their lines. */
export function findExamples(lines: readonly string[]): Example[] {
  const md = sharedSyntax()
  const visible = stripComments(lines.join('\n'), md)
  const shown = visible.split('\n')
  const tokens: Token[] = []
  md.block.parse(visible, md, {}, tokens)
  return tokens
    .filter((token) => isExample(token, shown))
    .map(({ map, markup }) => ({
      start: map![0],
      end: map![1] - 1,
      fence: markup,
    }))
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

/** Puts `fill(i)` where the page had its example `i`. */
export function insertExamples(
  html: string,
  { key }: ExampleSlots,
  fill: (index: number) => string,
): string {
  return html.replace(new RegExp(slotOf(key, '(\\d+)'), 'g'), (_, index) =>
    fill(Number(index)),
  )
}
