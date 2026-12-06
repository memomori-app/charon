import { expect, test } from 'vitest'
import { renderToHtml } from './parser.ts'
import { noteTags } from './tags.ts'

test('a note has the tags its page shows, from text and frontmatter', async () => {
  const source = '---\ntags: [trip]\n---\n#kyoto and `#code` and #2026'
  expect(noteTags(source)).toEqual(['kyoto', 'trip'])
  expect(await renderToHtml(source)).toContain('data-tag="kyoto"')
})

test('a tag in a comment or in link text is no tag, as on the page', async () => {
  const source =
    'Text %% #secret %% and [see #notatag](https://x.dev) [#ref][r] #real\n\n[r]: https://x.dev'
  expect(noteTags(source)).toEqual(['real'])
  const html = await renderToHtml(source)
  expect(html).not.toContain('data-tag="secret"')
  expect(html).not.toContain('data-tag="notatag"')
})

test('a tag in an HTML block or a fence is no tag, as on the page', async () => {
  const source = '<div>\n#inhtml\n</div>\n\n```\n#fenced\n```\n\n#real'
  expect(noteTags(source)).toEqual(['real'])
  const html = await renderToHtml(source)
  expect(html).not.toContain('data-tag="inhtml"')
  expect(html).toContain('data-tag="real"')
})
