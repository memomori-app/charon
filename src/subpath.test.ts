import { expect, test } from 'vitest'
import { fillEmbeds } from './assets.ts'
import { resolveLinks } from './links.ts'
import { renderToHtml } from './parser.ts'
import { sliceSubpath } from './subpath.ts'

const block = (source: string, id: string) =>
  sliceSubpath(source, { kind: 'block', id })

test('a trailing id marks its paragraph, heading or list item', () => {
  const note =
    '# Top ^top\n\none\ntwo ^p\n\n- a\n    - b ^item\n      - c\n    - d\n'
  expect(block(note, 'top')).toBe('# Top ^top')
  expect(block(note, 'p')).toBe('one\ntwo ^p')
  expect(block(note, 'item')).toBe('- b ^item\n  - c')
})

test('an id on its own line marks the whole block above it', () => {
  expect(block('intro\n\n- a\n\n- b\n\n^list\n\nend', 'list')).toBe(
    '- a\n\n- b',
  )
  expect(block('```\nx\n```\n^code\n', 'code')).toBe('```\nx\n```')
  expect(block('^first\n\ntext', 'first')).toBeUndefined()
})

test('an id in code or of another block marks nothing', () => {
  expect(block('```\nx ^a\n```\n\ny ^b', 'a')).toBeUndefined()
})

const folder = {
  url: '/a',
  has: () => true,
  read: () => 'first\n\nsecond ^b\n\nthird',
}
const filled = async (source: string) =>
  fillEmbeds(await renderToHtml(source), folder)

test('an embed of a block shows that block alone', async () => {
  const { html, broken } = await filled('![[n#^b]]')
  expect(html).toContain('second')
  expect(html).not.toMatch(/first|third/)
  expect(broken).toEqual([])
})

test('an embed that names no block or no file is broken, and the page still builds', async () => {
  for (const embed of ['![[n#^b x]]', '![[n#^none]]', '![[#F]]'])
    expect((await filled(`## F\n\n${embed}`)).broken).toEqual([embed])
})

test('a link to a block lands on it, and a malformed one is broken', async () => {
  const { html, broken } = resolveLinks(
    await renderToHtml('here ^dock\n\n[[Ferry#^dock]] [[Ferry#^a b]]'),
    { wiki: () => '/ferry' },
  )
  expect(html).toContain('href="/ferry#^dock"')
  expect(html).toContain('id="^dock"')
  expect(broken).toEqual(['link [[Ferry#^a b]]'])
})
