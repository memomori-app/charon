import { expect, test } from 'vitest'
import {
  exampleFrame,
  exampleSlots,
  exampleSource,
  insertExamples,
} from './examples.ts'
import { renderToHtml } from './parser.ts'
import { renderStaticPage } from './static-page.ts'

async function slotted(source: string) {
  const slots = exampleSlots()
  return { html: await renderToHtml(source, { examples: slots }), slots }
}

test('an example renders twice: as its source beside its output, or as its output alone', async () => {
  const { html, slots } = await slotted(
    ['Before', '', '```example', '**Bold**', '```', '', 'After'].join('\n'),
  )
  expect(slots.examples).toEqual(['**Bold**'])
  const output = await renderToHtml(slots.examples[0]!)
  const source = await renderToHtml(exampleSource(slots.examples[0]!))

  const framed = insertExamples(html, slots, () => exampleFrame(source, output))
  expect(framed).toContain('charon-example-source')
  expect(framed).toContain('**Bold**')
  expect(framed).toContain('<strong>Bold</strong>')

  const bare = insertExamples(html, slots, () => output)
  expect(bare).not.toContain('charon-example')
  expect(bare).toContain('<strong>Bold</strong>')
})

test('an example holding a code fence shows it inside a longer fence', () => {
  expect(exampleSource('```js\nrun()\n```')).toBe(
    '````md\n```js\nrun()\n```\n````',
  )
})

test('an example fence inside a longer fence, a list or a comment, or left open, stays as written', async () => {
  const { slots } = await slotted(
    [
      '`````md',
      '````example',
      '**Bold**',
      '````',
      '`````',
      '',
      '%%',
      '```example',
      '**Hidden**',
      '```',
      '%%',
      '',
      '- ```example',
      '  listed',
      '  ```',
      '',
      '```example',
      '_real_',
      '```',
      '',
      '```example',
      'open',
    ].join('\n'),
  )
  expect(slots.examples).toEqual(['_real_'])
})

test('a Windows file shows its examples', async () => {
  const { html } = await renderStaticPage('```example\r\n**a**\r\n```\r\n', {
    examples: true,
  })
  expect(html).toContain('charon-example-output')
})

test('a comment shaped like a slot is only a comment', async () => {
  const comment = '<!--charon-example-0-->'
  for (const examples of [undefined, true] as const) {
    const { html } = await renderStaticPage(
      `${comment}\n\n\`\`\`example\na\n\`\`\``,
      { examples },
    )
    expect(html).toContain(comment)
  }
})
