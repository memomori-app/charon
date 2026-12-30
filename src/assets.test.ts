import { expect, test } from 'vitest'
import { fillEmbeds, fillImages, type AssetFolder } from './assets.ts'
import { renderToHtml } from './parser.ts'

const notes: Record<string, string> = {
  'Trip plan.md': '# Trip\n\n## Budget\n\n¥10k\n\n## Days\n\nTwo',
  'trips/Kyoto.md':
    '# Kyoto\n\n![Temple](temple.webp)\n\n![[Trip plan#Budget]]',
  'Loop.md': '![[Loop]]',
}
const folder: AssetFolder = {
  url: '/docs/assets',
  has: (name) =>
    ['fuji.webp', 'trips/temple.webp'].includes(name) || name in notes,
  read: (name) => notes[name],
}

test('an image the parser left without a src gets one, so the browser loads it', async () => {
  const { html, broken } = await fillImages(
    await renderToHtml('![Mount Fuji](/docs/assets/fuji.webp){width=240}'),
    folder,
  )
  expect(html).toContain('src="/docs/assets/fuji.webp"')
  expect(html).toContain('width="240"')
  expect(html).not.toContain('data-blob-path')
  expect(broken).toEqual([])
})

test('every image outside the folder or missing from it is reported, and one that climbs out throws', async () => {
  const { broken } = await fillImages(
    await renderToHtml('![](fuji.webp) ![](/docs/assets/gone.webp)'),
    folder,
  )
  expect(broken).toEqual([
    'image fuji.webp is not under /docs/assets/',
    'image /docs/assets/gone.webp',
  ])
  await expect(
    fillImages('<img data-blob-path="/docs/assets/../secret.webp">', folder),
  ).rejects.toThrow('outside the asset folder')
})

test('an embed shows an image at its width, or one section of a note', async () => {
  const { html, broken } = await fillEmbeds(
    await renderToHtml(
      '![[fuji.webp|240]]\n\n![[ fuji.webp | 120 ]]\n\n![[Trip plan#Budget]]\n\n![[Gone]]',
    ),
    folder,
  )
  expect(html).toContain(
    '<img src="/docs/assets/fuji.webp" alt="fuji.webp" width="240">',
  )
  expect(html).toContain(
    '<img src="/docs/assets/fuji.webp" alt="fuji.webp" width="120">',
  )
  expect(html).toContain('¥10k')
  expect(html).not.toContain('Two')
  expect(broken).toEqual(['![[Gone]]'])
})

test('an embed given a width and a height keeps its shape inside that box', async () => {
  const { html } = await fillEmbeds(
    await renderToHtml('![[fuji.webp|300x200]]'),
    folder,
  )
  expect(html).toContain(
    'width="300" style="aspect-ratio:300/200;object-fit:contain"',
  )
})

test('an embedded note fills its own embeds, and its images resolve beside it', async () => {
  const embedded = await fillEmbeds(
    await renderToHtml('![[trips/Kyoto]]'),
    folder,
  )
  expect(embedded.html).toContain('¥10k')
  expect(embedded.html).not.toContain('data-file-id')
  const { html, broken } = await fillImages(embedded.html, folder)
  expect(html).toContain('src="/docs/assets/trips/temple.webp"')
  expect(broken).toEqual([])
  await expect(
    fillEmbeds(await renderToHtml('![[Loop]]'), folder),
  ).rejects.toThrow('![[Loop]] embeds itself: Loop.md → Loop.md')
})

test('an embed inside a callout or another block is filled too', async () => {
  const { html, broken } = await fillEmbeds(
    await renderToHtml(
      '> [!NOTE]\n> ![[fuji.webp]]\n\n<div>\n\n![[Trip plan#Days]]\n\n</div>',
    ),
    folder,
  )
  expect(html).toContain('<img src="/docs/assets/fuji.webp"')
  expect(html).toContain('Two')
  expect(html).not.toContain('data-file-id')
  expect(broken).toEqual([])
})

test('a section embed skips headings inside code blocks', async () => {
  const fenced: AssetFolder = {
    url: '/a',
    has: () => true,
    read: () => '```sh\n# Install\nnpm i\n```\n\n# Install\n\nReal section.',
  }
  const { html } = await fillEmbeds(
    await renderToHtml('![[note#Install]]'),
    fenced,
  )
  expect(html).toContain('Real section.')
  expect(html).not.toContain('npm i')
})

test('a section embed finds its heading by the words it shows, and a missing section is broken', async () => {
  const sections: AssetFolder = {
    url: '/a',
    has: () => true,
    read: () =>
      '# Guide\n\n## The `npm` setup {#setup}\n\nInstall\n\n## Use\n\nRun',
  }
  const found = await fillEmbeds(
    await renderToHtml('![[guide#The npm setup]]'),
    sections,
  )
  expect(found.html).toContain('Install')
  expect(found.html).not.toContain('Run')
  expect(found.broken).toEqual([])

  const missing = await fillEmbeds(
    await renderToHtml('![[guide#Nowhere]]'),
    sections,
  )
  expect(missing.html).not.toContain('Install')
  expect(missing.broken).toEqual(['![[guide#Nowhere]]'])
})

test('a link in an embedded note names the note it was written in', async () => {
  const nested: AssetFolder = {
    url: '/a',
    has: () => true,
    read: (name) =>
      name === 'trips/Kyoto.md'
        ? '[plan](plan.md) [web](https://x.dev)'
        : undefined,
  }
  const { html } = await fillEmbeds(
    await renderToHtml('[home](home.md)\n\n![[trips/Kyoto]]'),
    nested,
  )
  expect(html).toContain('<a href="home.md">home</a>')
  expect(html).toContain(
    '<a href="plan.md" data-embed-from="trips/Kyoto.md">plan</a>',
  )
  expect(html).toContain('<a href="https://x.dev">web</a>')
})
