import { describe, expect, test } from 'vitest'
import { createRenderer, renderToHtml } from './parser.ts'

describe('rendering the note syntax', () => {
  test('keeps nested inline formatting inside links and extension tags', async () => {
    const html = await renderToHtml(
      '[**bold** and *italic*](https://example.com) ==**marked**==',
    )
    expect(html).toContain(
      '<a href="https://example.com"><strong>bold</strong> and <em>italic</em></a>',
    )
    expect(html).toContain('<mark><strong>marked</strong></mark>')
  })

  test('keeps authored attributes without treating dollar signs as replacements', async () => {
    const html = await renderToHtml(
      '## Heading {#custom .title data-price="$&"}\n\n[Link](https://example.com){.button}',
    )
    expect(html).toContain('<h2 id="custom" class="title" data-price="$&amp;">')
    expect(html).toContain(
      '<a href="https://example.com" class="button">Link</a>',
    )
    expect(html.match(/id="custom"/g)).toHaveLength(1)
  })

  test('keeps footnote return links for repeated references', async () => {
    const html = await renderToHtml(
      'First[^note] and second[^note].\n\n[^note]: **Definition**.',
    )
    expect(html).toContain('<strong>Definition</strong>')
    expect(html).toContain('href="#fnref1"')
    expect(html).toContain('href="#fnref1:1"')
  })

  test('keeps source ranges on nested quotes, lists and table cells', async () => {
    const html = await renderToHtml(
      '> quoted\n>\n> - item\n\n| Name |\n| --- |\n| value |',
      { sourceLines: true },
    )
    expect(html).toContain(
      '<blockquote data-source-line-start="0" data-source-line-end="2">',
    )
    expect(html).toContain(
      '<p data-source-line-start="0" data-source-line-end="0">quoted</p>',
    )
    expect(html).toContain(
      '<li data-source-line-start="2" data-source-line-end="2">item</li>',
    )
    expect(html).toContain(
      '<table data-source-line-start="4" data-source-line-end="6">',
    )
    expect(html).toContain('<td>value</td>')
  })

  test('renders an ordered list that starts past one, whose start markdown-it stores as a number', async () => {
    const html = await renderToHtml(
      '1. first\n\n```bash\necho hi\n```\n\n2. second',
    )
    expect(html).toContain('<ol start="2">')
  })

  test('keeps loose list paragraphs and nested code blocks', async () => {
    const html = await renderToHtml(
      '- first\n\n  second\n\n  ```js\n  const value = 1\n  ```\n\n- last',
    )
    expect(html).toContain('<p>first</p>')
    expect(html).toContain('<p>second</p>')
    expect(html).toContain('th-keyword')
    expect(html.match(/<pre\b/g)).toHaveLength(1)
    expect(html.match(/<code\b/g)).toHaveLength(1)
    expect(html).toContain('<p>last</p>')
  })

  test('keeps indented code literal and retains its source range', async () => {
    const html = await renderToHtml(
      '    <script>alert(1)</script>\n    const value = 1',
      { sourceLines: true },
    )
    expect(html).toContain(
      'data-source-line-start="0" data-source-line-end="1"',
    )
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>')
  })

  test('the words after a fence language reach its renderer as meta', async () => {
    const seen: (string | undefined)[] = []
    await createRenderer({
      fences: {
        query: (block) => {
          seen.push(block.meta)
          return ''
        },
      },
    }).render('```query sort=-price view=table\n[a]\n```\n\n```query\n[b]\n```')
    expect(seen).toEqual(['sort=-price view=table', undefined])
  })
})

test('struck text is a deletion, a hard break is a bare br, and the output has no trailing newline, as the old renderer wrote them', async () => {
  expect(await renderToHtml('~~gone~~')).toBe('<p><del>gone</del></p>')
  expect(await renderToHtml('one  \ntwo')).toBe('<p>one<br>two</p>')
})

test('a wikilink with an alias stays in its table cell', async () => {
  const holder = document.createElement('div')
  holder.innerHTML = await renderToHtml(
    '| a | b |\n| - | - |\n| [[Note|alias]] | ![[x.png|20]] |',
  )
  const cells = [...holder.querySelectorAll('td')]
  expect(cells).toHaveLength(2)
  expect(cells[0]!.querySelector('a')!.dataset.linkId).toBe('Note|alias')
  expect(cells[0]!.textContent).toBe('alias')
  expect((cells[1]!.firstElementChild as HTMLElement).dataset.fileId).toBe(
    'x.png|20',
  )
})

test('the line after an embed is Markdown, not part of the embed', async () => {
  expect(await renderToHtml('![[note]]\n**bold**')).toBe(
    '<div class="embed-container" data-file-id="note"></div>\n<p><strong>bold</strong></p>',
  )
})
