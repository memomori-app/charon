import { expect, test } from 'vitest'
import {
  exampleFrame,
  exampleSource,
  extractExamples,
  insertExamples,
} from './examples.ts'
import { renderToHtml } from './parser.ts'

test('an example renders twice: as its source beside its output, or as its output alone', async () => {
  const { markdown, examples } = extractExamples(
    ['Before', '', '```example', '**Bold**', '```', '', 'After'].join('\n'),
  )
  expect(examples).toEqual(['**Bold**'])
  const html = await renderToHtml(markdown)
  const output = await renderToHtml(examples[0]!)
  const source = await renderToHtml(exampleSource(examples[0]!))

  const framed = insertExamples(html, () => exampleFrame(source, output))
  expect(framed).toContain('charon-example-source')
  expect(framed).toContain('**Bold**')
  expect(framed).toContain('<strong>Bold</strong>')

  const bare = insertExamples(html, () => output)
  expect(bare).not.toContain('charon-example')
  expect(bare).toContain('<strong>Bold</strong>')
})

test('an example holding a code fence shows it inside a longer fence', () => {
  expect(exampleSource('```js\nrun()\n```')).toBe(
    '````md\n```js\nrun()\n```\n````',
  )
})

test('an example fence quoted inside a longer fence or comment stays as written', () => {
  const quoted = ['`````md', '````example', '**Bold**', '````', '`````'].join(
    '\n',
  )
  const commented = ['%%', '```example', '**Hidden**', '```', '%%'].join('\n')
  const { markdown, examples } = extractExamples(
    [quoted, '', commented, '', '```example', '_real_', '```'].join('\n'),
  )
  expect(examples).toEqual(['_real_'])
  expect(markdown).toBe(`${quoted}\n\n${commented}\n\n<!--charon-example-0-->`)
})
