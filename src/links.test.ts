import { expect, test } from 'vitest'
import { resolveLinks } from './links.ts'
import { renderToHtml } from './parser.ts'

const routes: Record<string, string> = { 'guide.md': '/guide', Guide: '/guide' }
const resolver = {
  file: (path: string) => routes[path],
  wiki: (name: string) => routes[name],
}

test('a Markdown file link becomes its route, keeping the anchor; a web link is left alone', async () => {
  const { html, broken } = resolveLinks(
    await renderToHtml(
      '[a](guide.md#setup) [b](https://example.com/x.md) [c](missing.md)',
    ),
    resolver,
  )
  expect(html).toContain('<a href="/guide#setup">a</a>')
  expect(html).toContain('<a href="https://example.com/x.md">b</a>')
  expect(html).toContain('<a href="missing.md">c</a>')
  expect(broken).toEqual(['link missing.md'])
})

test('a wikilink gets an href and a heading slug, a same-page one only the slug, and an unknown one is marked broken', async () => {
  const { html, broken } = resolveLinks(
    await renderToHtml('[[Guide#Getting Started|go]] [[#Notes]] [[Nowhere]]'),
    resolver,
  )
  expect(html).toContain('href="/guide#getting-started"')
  expect(html).toContain('href="#notes"')
  expect(html).toContain(
    'class="wiki-link wiki-link-broken" data-link-id="Nowhere"',
  )
  expect(broken).toEqual(['link [[Nowhere]]'])
})
