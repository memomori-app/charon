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

test('a link in an embedded note resolves from that note, and a stray % does not throw', async () => {
  const seen: [string, string | undefined][] = []
  const { html, broken } = resolveLinks(
    '<a href="plan.md" data-embed-from="trips/Kyoto.md">plan</a><a href="100%.md">all</a>',
    {
      file: (path, embed) => {
        seen.push([path, embed])
        return embed ? `/trips/${path.replace(/\.md$/, '')}` : undefined
      },
    },
  )
  expect(seen).toEqual([
    ['plan.md', 'trips/Kyoto.md'],
    ['100%.md', undefined],
  ])
  expect(html).toBe('<a href="/trips/plan">plan</a><a href="100%.md">all</a>')
  expect(broken).toEqual(['link 100%.md'])
})
