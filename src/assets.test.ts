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
  const { html, broken } = fillImages(
    await renderToHtml('![Mount Fuji](/docs/assets/fuji.webp){width=240}'),
    folder,
  )
  expect(html).toContain('src="/docs/assets/fuji.webp"')
  expect(html).toContain('width="240"')
  expect(html).not.toContain('data-blob-path')
  expect(broken).toEqual([])
})

test('every image outside the folder or missing from it is reported, and one that climbs out throws', async () => {
  const { broken } = fillImages(
    await renderToHtml('![](fuji.webp) ![](/docs/assets/gone.webp)'),
    folder,
  )
  expect(broken).toEqual([
    'image fuji.webp is not under /docs/assets/',
    'image /docs/assets/gone.webp',
  ])
  expect(() =>
    fillImages('<img data-blob-path="/docs/assets/../secret.webp">', folder),
  ).toThrow('outside the asset folder')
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

test('an embedded note fills its own embeds, and its images resolve beside it', async () => {
  const embedded = await fillEmbeds(
    await renderToHtml('![[trips/Kyoto]]'),
    folder,
  )
  expect(embedded.html).toContain('¥10k')
  expect(embedded.html).not.toContain('data-file-id')
  const { html, broken } = fillImages(embedded.html, folder)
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
