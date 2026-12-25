import { expect, test } from 'vitest'
import { linkHeadings } from './heading-links.ts'
import { renderToHtml } from './parser.ts'

test('second and third level headings get an anchor link and are listed, others are left alone', async () => {
  const { html, headings } = linkHeadings(
    await renderToHtml(
      '# Title\n\n## Tips & `tricks`\n\n### More\n\n#### Deep',
    ),
  )
  expect(headings).toEqual([
    {
      level: 2,
      id: 'tips-tricks',
      text: 'Tips & tricks',
      html: 'Tips &amp; tricks',
    },
    { level: 3, id: 'more', text: 'More', html: 'More' },
  ])
  expect(html).toContain(
    '<a href="#more" aria-label="Link to More" class="charon-anchor">#</a>',
  )
  expect(html).not.toMatch(/<h[14][^>]*class="charon-heading"/)
})

test('a heading with authored attributes still gets its anchor and keeps its classes', async () => {
  const { html, headings } = linkHeadings(
    await renderToHtml('## Big one {.big data-x="1"}'),
  )
  expect(headings).toEqual([
    { level: 2, id: 'big-one', text: 'Big one', html: 'Big one' },
  ])
  const heading = new DOMParser()
    .parseFromString(html, 'text/html')
    .querySelector('h2')!
  expect(heading.className).toBe('big charon-heading')
  expect(heading.dataset.x).toBe('1')
  expect(heading.querySelector('a.charon-anchor')!.getAttribute('href')).toBe(
    '#big-one',
  )
})

test('rewriting a heading keeps the meaning of every attribute, named entities included', async () => {
  const { html } = linkHeadings(
    await renderToHtml('<h2 id="a" title="caf&eacute; &copy; &amp;">A</h2>'),
  )
  const heading = new DOMParser()
    .parseFromString(html, 'text/html')
    .querySelector('h2')!
  expect(heading.title).toBe('café © &')
})

test('a tag named in a comment does not swallow the next heading', async () => {
  const html = await renderToHtml(
    '<!-- put an <h2> here -->\n\n## One\n\n## Two',
  )
  expect(linkHeadings(html).headings.map(({ text }) => text)).toEqual([
    'One',
    'Two',
  ])
})
