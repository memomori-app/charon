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
  expect(page.headings.map(({ id }) => id)).toEqual(['try-it'])
})

test('each option turns on one module, and examples fill like the page around them', async () => {
  const { html, searchHtml, headings } = await renderStaticPage(source, {
    headings: { levels: [2] },
    examples: true,
    assets: { url: '/a', has: () => true, read: () => undefined },
    diagrams: true,
  })
  expect(headings).toEqual([
    { level: 2, id: 'try-it', text: 'Try it', html: 'Try it' },
  ])
  expect(html).toContain('charon-example-source')
  expect(html).toContain('<img src="/a/fuji.webp"')
  expect(html).toContain('<svg')
  expect(searchHtml).not.toContain('charon-example-source')
  expect(searchHtml).toContain('<img src="/a/fuji.webp"')
})

const notesFolder = (files: Record<string, string>) => ({
  url: '/a',
  has: (name: string) => name in files,
  read: (name: string) => files[name],
})

test('an embedded note resolves its links, reports its broken ones and takes heading ids the page left free', async () => {
  const page = await renderStaticPage('## Intro\n\n![[note]]', {
    headings: true,
    assets: notesFolder({
      'note.md': '## Intro\n\nSee [[Guide]] and [[Nowhere]].',
    }),
    links: { wiki: (name) => (name === 'Guide' ? '/guide' : undefined) },
  })
  expect(page.html).toContain('<h2 id="intro" class="charon-heading">')
  expect(page.html).toContain('<h2 id="intro-1">Intro</h2>')
  expect(page.html).toContain('href="/guide"')
  expect(page.broken).toEqual(['link [[Nowhere]]'])
  expect(page.headings.map(({ id }) => id)).toEqual(['intro'])
})

test('a heading link finds the id the heading has, authored or deduplicated', async () => {
  const page = await renderStaticPage(
    '## Setup {#custom}\n\n## Tom & Jerry\n\n[[#Setup]] [[#Tom & Jerry]] [[Guide#Install]]',
    {
      headings: true,
      links: {
        wiki: () => '/guide',
        heading: (name, heading) =>
          name === 'Guide' && heading === 'Install' ? 'get-it' : undefined,
      },
    },
  )
  expect(page.html).toContain('href="#custom"')
  expect(page.html).toContain('href="#tom-jerry"')
  expect(page.html).toContain('href="/guide#get-it"')
})

test('an anchor label gets the plain heading text and is escaped once', async () => {
  const { html } = await renderStaticPage('## Tom & "Jerry"', {
    headings: { anchorLabel: (text) => `Link to "${text}"` },
  })
  expect(html).toContain(
    'aria-label="Link to &quot;Tom &amp; &quot;Jerry&quot;&quot;"',
  )
})

test('static pages resolve embeds and images from an async asset folder', async () => {
  const { html, broken } = await renderStaticPage(
    '![Alt](/a/pic.png)\n\n![[note]]',
    {
      assets: {
        url: '/a',
        has: async (name) => name === 'pic.png' || name === 'note.md',
        read: async (name) => (name === 'note.md' ? 'Async note.' : undefined),
      },
    },
  )
  expect(broken).toEqual([])
  expect(html).toContain('<img alt="Alt" src="/a/pic.png">')
  expect(html).toContain('Async note.')
})

const ids = (html: string) =>
  Array.from(html.matchAll(/\sid="([^"]*)"/g), (match) => match[1]!)

test('a page, its examples and its embeds share no id', async () => {
  const example = '```example\n## Setup\n\nx[^1] ^b\n\n[^1]: y\n```'
  const { html } = await renderStaticPage(
    `## Setup\n\na[^1] ^b\n\n${example}\n\n${example}\n\n![[n]]\n\n[^1]: page`,
    {
      examples: true,
      assets: notesFolder({ 'n.md': '## Setup\n\nb[^1] ^b\n\n[^1]: note' }),
    },
  )
  expect(new Set(ids(html)).size).toBe(ids(html).length)
  expect(ids(html).filter((id) => id.startsWith('setup'))).toHaveLength(4)
})

test('a link to a place in its own note finds it, on the page or in an embed', async () => {
  const note = '## Setup\n\nx ^b\n\n[[#Setup]] [[#^b]] [y](#setup)'
  const { html } = await renderStaticPage(`![[n]]\n\n${note}`, {
    assets: notesFolder({ 'n.md': note }),
    links: { wiki: () => undefined },
  })
  expect(html.match(/href="#[^"]*"/g)).toEqual([
    'href="#setup-1"',
    'href="#^b-1"',
    'href="#setup-1"',
    'href="#setup"',
    'href="#^b"',
    'href="#setup"',
  ])
})
