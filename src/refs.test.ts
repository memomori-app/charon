import { describe, expect, test } from 'vitest'
import { fillEmbeds } from './assets.ts'
import { createSyntax } from './markdown.ts'

const syntax = createSyntax()
const render = (source: string) => syntax.render(source)

function rendered(source: string): HTMLElement {
  const holder = document.createElement('div')
  holder.innerHTML = render(source)
  return holder
}

function anchors(source: string): { id: string; text: string }[] {
  return [...rendered(source).querySelectorAll<HTMLElement>('a.wiki-link')].map(
    (a) => ({ id: a.dataset.linkId!, text: a.textContent! }),
  )
}

function embeds(source: string): { tag: string; id: string }[] {
  return [
    ...rendered(source).querySelectorAll<HTMLElement>('.embed-container'),
  ].map((el) => ({ tag: el.tagName.toLowerCase(), id: el.dataset.fileId! }))
}

describe('refs', () => {
  describe('wiki links', () => {
    test('a ref travels whole, and reads as the file name', () => {
      expect(anchors('[[People/James Clear]]')).toEqual([
        { id: 'People/James Clear', text: 'James Clear' },
      ])
    })

    test('a spelled-out extension is not part of what the link reads as', () => {
      expect(anchors('[[People/James Clear.md]]')).toEqual([
        { id: 'People/James Clear.md', text: 'James Clear' },
      ])
      expect(anchors('[[Images/photo.png]]')).toEqual([
        { id: 'Images/photo.png', text: 'photo' },
      ])
    })

    test('display text is kept in the ref and shown as the text', () => {
      expect(anchors('[[James Clear|James]]')).toEqual([
        { id: 'James Clear|James', text: 'James' },
      ])
    })

    test('a subpath reads after the file name', () => {
      expect(anchors('[[James Clear#Books]]')).toEqual([
        { id: 'James Clear#Books', text: 'James Clear > Books' },
      ])
    })

    test('a block ref reads as the block it names', () => {
      expect(anchors('[[James Clear#^quote-of-the-day]]')).toEqual([
        {
          id: 'James Clear#^quote-of-the-day',
          text: 'James Clear > ^quote-of-the-day',
        },
      ])
    })

    test('a ref with no path reads as the place alone', () => {
      expect(anchors('[[#Introduction]]')).toEqual([
        { id: '#Introduction', text: 'Introduction' },
      ])
    })

    test('a link mid-sentence keeps the sentence around it', () => {
      expect(render('before [[Note]] after')).toMatch(
        /^<p>before <a .*<\/a> after<\/p>\n$/,
      )
    })

    test('an unclosed ref is left as written', () => {
      expect(render('[[Note')).toBe('<p>[[Note</p>\n')
    })

    test('quotes and angle brackets in a ref cannot break out of the attribute', () => {
      const html = render('[[a"b<c&d]]')
      expect(html).toContain('data-link-id="a&quot;b&lt;c&amp;d"')
      const holder = document.createElement('div')
      holder.innerHTML = html
      expect(holder.querySelector('a')!.dataset.linkId).toBe('a"b<c&d')
    })
  })

  describe('embeds', () => {
    test('an embed on a line of its own is a block', () => {
      expect(embeds('![[abc123]]')).toEqual([{ tag: 'div', id: 'abc123' }])
    })

    test('an embed written mid-sentence is inline', () => {
      expect(embeds('text ![[abc]] text')).toEqual([{ tag: 'span', id: 'abc' }])
    })

    test('the whole ref travels, dimensions and all', () => {
      expect(embeds('![[photo.png|300x200]]')).toEqual([
        { tag: 'div', id: 'photo.png|300x200' },
      ])
      expect(embeds('![[James Clear#Books]]')).toEqual([
        { tag: 'div', id: 'James Clear#Books' },
      ])
    })

    test('two inline embeds on one line are two embeds', () => {
      expect(
        embeds('a ![[one.png]] b ![[two.png]] c').map((e) => e.id),
      ).toEqual(['one.png', 'two.png'])
    })

    test('includes source line attrs for embeds when asked', () => {
      const result = syntax.render('![[abc]]', {
        sourceLines: true,
      })
      expect(result).toContain('data-source-line-start="0"')
      expect(result).toContain('data-source-line-end="0"')
    })
  })

  describe('block ids', () => {
    test('a trailing id becomes an anchor and leaves the text', () => {
      expect(render('Some paragraph text. ^block-id')).toBe(
        '<p>Some paragraph text. <span class="block-anchor" data-block-id="block-id" id="^block-id"></span></p>\n',
      )
    })

    test('an id on a line of its own becomes an anchor of its own', () => {
      expect(render('^my-list')).toBe(
        '<div class="block-anchor" data-block-id="my-list" id="^my-list"></div>\n',
      )
    })

    test('an id is letters, numbers and dashes', () => {
      expect(render('text ^a-1')).toContain('data-block-id="a-1"')
      expect(render('text ^has_underscore')).not.toContain('block-anchor')
      expect(render('text ^has space')).not.toContain('block-anchor')
    })

    test('a caret mid-line is not an id', () => {
      expect(render('a ^id b')).not.toContain('block-anchor')
    })

    test('superscript is not a block id', () => {
      expect(render('X^2^')).toContain('<sup>2</sup>')
    })

    test('a footnote reference is not a block id', () => {
      expect(render('a sentence. [^1]')).not.toContain('block-anchor')
    })

    test('a block id and a link live on one line', () => {
      const result = render('see [[Note]] ^ref')
      expect(result).toContain('data-link-id="Note"')
      expect(result).toContain('data-block-id="ref"')
    })
  })

  describe('code is shown, not expanded', () => {
    test('does not match inside code fences', () => {
      const source = ['```', '![[abc]]', '[[Note]]', '^id', '```'].join('\n')
      expect(render(source)).not.toMatch(/<a|<span|<div/)
    })

    test('does not match inside indented code blocks, while still expanding list continuations', () => {
      const indented = ['    ![[abc]]', '    [[Note]]', '    ^id'].join('\n')
      expect(render(indented)).not.toMatch(/<a|<span|<div/)

      const inList = '- item\n\n    [[Note]]'
      expect(render(inList)).toContain('data-link-id="Note"')
    })
  })

  test('a fence opened on a list marker line ends where the parser ends it', () => {
    expect(anchors('- ```\n  code\n  ```\n\n[[Note]] text ^id')).toHaveLength(1)
    expect(anchors('> ```\n> code\n\n[[Note]]')).toHaveLength(1)
  })

  test('a fence deep in a list and a code span over two lines show links as typed', () => {
    expect(anchors('- a\n  - b\n\n    ```\n    [[Note]]\n    ```')).toEqual([])
    expect(anchors('a `x\n[[Note]]` b')).toEqual([])
  })

  test('math keeps its brackets and carets', () => {
    expect(render('$$\na = b ^2\n$$')).not.toContain('block-anchor')
    expect(anchors('$[[1,2]]$')).toEqual([])
  })

  test('a label shows as typed, not as Markdown', () => {
    expect(anchors('[[N*b*]]')).toEqual([{ id: 'N*b*', text: 'N*b*' }])
    expect(render('[[N*b*]]')).not.toContain('<em>')
  })

  test('an escaped ref stays text', () => {
    expect(anchors('\\[[Note]] \\![[Note]]')).toEqual([])
    expect(embeds('\\![[Note]]')).toEqual([])
  })

  test('a bar in a ref does not split a table cell, escaped or not', () => {
    const row = (cells: string) => `| a | b |\n| - | - |\n| ${cells} |`
    for (const cells of ['[[A|b]] | c', '[[A\\|b]] | c']) {
      expect(anchors(row(cells))).toEqual([{ id: 'A|b', text: 'b' }])
      expect(rendered(row(cells)).querySelectorAll('td')).toHaveLength(2)
    }
  })

  test('a caret at the end of a table cell is not a block id', () => {
    expect(render('| a |\n| - |\n| 10 ^2 |')).toContain('<td>10 ^2</td>')
  })

  test('the line after a standalone id is Markdown', () => {
    const html = render('- a\n\n^list\nNext **bold**')
    expect(html).toContain('<p>Next <strong>bold</strong></p>')
    expect(html).toContain('data-block-id="list"')
  })

  test('refs in an HTML block expand in its text, not in tags or comments', () => {
    const html =
      '<div>\n![[x.png]]\n[[Note]]\n<img alt="[[A]]">\n<!-- [[B]] -->\n</div>'
    expect(anchors(html).map(({ id }) => id)).toEqual(['Note'])
    expect(embeds(html)).toEqual([{ tag: 'span', id: 'x.png' }])
    expect(render(html)).toContain('alt="[[A]]"')
    expect(render(html)).toContain('<!-- [[B]] -->')
  })

  test.each(['![[n]] ', '- ![[n]]', '> ![[n]]'])(
    'an embed alone on its line holds a note outside any paragraph: %j',
    async (source) => {
      const { html } = await fillEmbeds(render(source), {
        url: '/a',
        has: () => true,
        read: () => '# T\n\nbody',
      })
      expect(html).not.toMatch(/<p>\s*<(div|span)/)
      expect(html).toContain('body')
    },
  )
})
