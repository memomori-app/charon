import { expect, test } from 'vitest'
import { renderToHtml } from './parser.ts'
import { renderStaticPage } from './static-page.ts'

const source = [
  '## Try it',
  '',
  '```example',
  '![[fuji.webp]]',
  '```',
  '',
  '```mermaid',
  'graph TD',
  '  A --> B',
  '```',
].join('\n')

test('with no options a static page is exactly what the parser renders', async () => {
  const page = await renderStaticPage(source)
  expect(page.html).toBe(await renderToHtml(source))
  expect(page.headings).toEqual([])
})

test('each option turns on one module, and examples fill like the page around them', async () => {
  const { html, searchHtml, headings } = await renderStaticPage(source, {
    headings: { levels: [2] },
    examples: true,
    assets: { url: '/a', has: () => true, read: () => undefined },
    diagrams: true,
  })
  expect(headings).toEqual([{ level: 2, id: 'try-it', text: 'Try it' }])
  expect(html).toContain('charon-example-source')
  expect(html).toContain('<img src="/a/fuji.webp"')
  expect(html).toContain('<svg')
  expect(searchHtml).not.toContain('charon-example-source')
  expect(searchHtml).toContain('<img src="/a/fuji.webp"')
})
