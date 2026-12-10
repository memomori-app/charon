import { describe, test, expect } from 'vitest'
import {
  createMarkdown,
  createRenderer,
  createSyntax,
  parseYouTubeId,
  preprocessSource,
} from './parser.ts'

const syntax = createSyntax()

describe('preprocessSource', () => {
  // The parser runs in a worker with no index, so nothing is resolved here: a
  // ref travels as the text it was written as, and the resolvers read it back
  // with the same parser.
  function anchors(source: string): { id: string; text: string }[] {
    const holder = document.createElement('div')
    holder.innerHTML = preprocessSource(source)
    return [...holder.querySelectorAll('a.wiki-link')].map((a) => ({
      id: (a as HTMLElement).dataset.linkId!,
      text: a.textContent!,
    }))
  }

  function embeds(source: string): { tag: string; id: string }[] {
    const holder = document.createElement('div')
    holder.innerHTML = syntax.render(preprocessSource(source))
    return [...holder.querySelectorAll('.embed-container')].map((el) => ({
      tag: el.tagName.toLowerCase(),
      id: (el as HTMLElement).dataset.fileId!,
    }))
  }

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
      const result = preprocessSource('before [[Note]] after')
      expect(result.startsWith('before ')).toBe(true)
      expect(result.endsWith(' after')).toBe(true)
    })

    test('an unclosed ref is left as written', () => {
      expect(preprocessSource('[[Note')).toBe('[[Note')
    })

    test('quotes and angle brackets in a ref cannot break out of the attribute', () => {
      const html = preprocessSource('[[a"b<c&d]]')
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
      const result = syntax.render(preprocessSource('![[abc]]'), {
        sourceLines: true,
      })
      expect(result).toContain('data-source-line-start="0"')
      expect(result).toContain('data-source-line-end="0"')
    })
  })

  describe('block ids', () => {
    test('a trailing id becomes an anchor and leaves the text', () => {
      expect(preprocessSource('Some paragraph text. ^block-id')).toBe(
        'Some paragraph text. <span class="block-anchor" data-block-id="block-id"></span>',
      )
    })

    test('an id on a line of its own becomes an anchor of its own', () => {
      expect(preprocessSource('^my-list')).toBe(
        '<div class="block-anchor" data-block-id="my-list"></div>',
      )
    })

    test('an id is letters, numbers and dashes', () => {
      expect(preprocessSource('text ^a-1')).toContain('data-block-id="a-1"')
      expect(preprocessSource('text ^has_underscore')).toBe(
        'text ^has_underscore',
      )
      expect(preprocessSource('text ^has space')).toBe('text ^has space')
    })

    test('a caret mid-line is not an id', () => {
      expect(preprocessSource('a ^id b')).toBe('a ^id b')
    })

    test('superscript is not a block id', () => {
      expect(preprocessSource('X^2^')).toBe('X^2^')
    })

    test('a footnote reference is not a block id', () => {
      expect(preprocessSource('a sentence. [^1]')).toBe('a sentence. [^1]')
    })

    test('a block id and a link live on one line', () => {
      const result = preprocessSource('see [[Note]] ^ref')
      expect(result).toContain('data-link-id="Note"')
      expect(result).toContain('data-block-id="ref"')
    })
  })

  describe('code is shown, not expanded', () => {
    test('does not match inside code fences', () => {
      const source = ['```', '![[abc]]', '[[Note]]', '^id', '```'].join('\n')
      expect(preprocessSource(source)).toBe(source)
    })

    test('does not match inside indented code blocks, while still expanding list continuations', () => {
      const indented = ['    ![[abc]]', '    [[Note]]', '    ^id'].join('\n')
      expect(preprocessSource(indented)).toBe(indented)

      const inList = '- item\n\n    [[Note]]'
      expect(preprocessSource(inList)).toContain('data-link-id="Note"')
    })
  })

  test('preserves non-ref lines exactly', () => {
    const source = ['hello', 'world', '', '# Heading', '- item'].join('\n')
    expect(preprocessSource(source)).toBe(source)
  })

  test('one line in, one line out, so a token still addresses its source', () => {
    const source = [
      '# Title',
      '',
      'text [[a]] and ![[b]] and ^id',
      '',
      '![[c]]',
      '',
      '```',
      '[[d]]',
      '```',
      '^tail',
    ].join('\n')

    expect(preprocessSource(source).split('\n')).toHaveLength(
      source.split('\n').length,
    )
  })
})

describe('parseYouTubeId', () => {
  test('reads the id from every YouTube URL form', () => {
    expect(
      [
        'https://www.youtube.com/watch?v=NnTvZWp5Q7o',
        'https://youtube.com/watch?v=abc123',
        'https://m.youtube.com/watch?v=abc123',
        'https://youtu.be/NnTvZWp5Q7o',
        'https://www.youtube.com/embed/NnTvZWp5Q7o',
      ].map(parseYouTubeId),
    ).toEqual(['NnTvZWp5Q7o', 'abc123', 'abc123', 'NnTvZWp5Q7o', 'NnTvZWp5Q7o'])
  })

  test('is null for anything else', () => {
    expect(
      ['https://example.com/watch?v=abc', 'not a url', 'https://youtu.be/'].map(
        parseYouTubeId,
      ),
    ).toEqual([null, null, null])
  })
})

describe('createMarkdown', () => {
  test('renders mermaid fences as divs with data-content', async () => {
    const md = await createMarkdown()
    const html = md.render('```mermaid\ngraph LR\n  A-->B\n```')
    expect(html).toContain('class="mermaid"')
    expect(html).toContain('data-content')
    const match = html.match(/data-content="([^"]+)"/)
    expect(match).not.toBeNull()
    const decoded = decodeURIComponent(escape(atob(match![1])))
    expect(decoded).toBe('graph LR\n  A-->B')
  })

  test('a YouTube image becomes an embed the browser keeps inside its paragraph', async () => {
    const md = await createMarkdown()
    const html = md.render(
      'Watch ![](https://www.youtube.com/watch?v=NnTvZWp5Q7o) now',
    )
    const body = new DOMParser().parseFromString(html, 'text/html').body
    expect(body.querySelectorAll('p')).toHaveLength(1)
    expect(
      body.querySelector('p > .iframe-container > iframe')?.getAttribute('src'),
    ).toBe('https://www.youtube-nocookie.com/embed/NnTvZWp5Q7o')
    expect(body.querySelector('p')!.textContent).toBe('Watch  now')
  })

  test.each([
    ['{width=480}', 'max-width:480px;'],
    ['{width=50%}', 'max-width:50%;'],
    [
      '{width=640 height=360}',
      'max-width:640px;aspect-ratio:auto;height:360px;',
    ],
  ])('sizes a YouTube embed from %s', async (attrs, style) => {
    const md = await createMarkdown()
    const html = md.render(
      `![](https://www.youtube.com/watch?v=NnTvZWp5Q7o)${attrs}`,
    )
    expect(html).toContain('class="iframe-container"')
    expect(html).toContain(style)
  })

  test('renders non-YouTube image as normal img', async () => {
    const md = await createMarkdown()
    const html = md.render('![alt](https://example.com/image.png)')
    expect(html).toContain('<img')
    expect(html).toContain('src="https://example.com/image.png"')
    expect(html).not.toContain('iframe')
  })

  test('hands a file path over instead of a src the browser would chase', async () => {
    const md = await createMarkdown()
    const html = md.render('![alt](assets/tux.png)')
    // No src at all: left in place the browser would request a page from the
    // app and render a broken image before the resolver ever ran.
    expect(html).not.toContain('src=')
    expect(html).toContain('data-blob-path="assets/tux.png"')
    expect(html).toContain('alt="alt"')
  })

  test('a climbing or rooted path is a file path too', async () => {
    const md = await createMarkdown()
    expect(md.render('![](../tux.png)')).toContain(
      'data-blob-path="../tux.png"',
    )
    expect(md.render('![](/tux.png)')).toContain('data-blob-path="/tux.png"')
  })

  test('leaves a url, a data uri and a fragment alone', async () => {
    const md = await createMarkdown()
    for (const src of [
      'https://example.com/tux.png',
      'data:image/png;base64,iVBOR',
      '//example.com/tux.png',
    ]) {
      const html = md.render(`![](${src})`)
      expect(html).toContain(`src="${src}"`)
      expect(html).not.toContain('data-blob-path')
    }
  })

  test('keeps the attrs a sized local image was given', async () => {
    const md = await createMarkdown()
    const html = md.render('![alt](assets/tux.png){width=150}')
    expect(html).toContain('data-blob-path="assets/tux.png"')
    expect(html).toContain('width="150"')
  })
})

test('each markdown instance is its own, so a plugin on one leaves rendering alone', async () => {
  const mine = await createMarkdown()
  mine.renderer.rules.strong_open = () => '<b>'
  expect(mine.render('**x**')).toContain('<b>')
  expect(await createMarkdown()).not.toBe(mine)
  const { renderToHtml } = await import('./parser.ts')
  expect(await renderToHtml('**x**')).toContain('<strong>')
})

test('a YouTube embed takes a size only as a CSS length', async () => {
  const md = await createMarkdown()
  const render = (attrs: string) =>
    md.render(`![v](https://youtu.be/abc){${attrs}}`)
  expect(render('width=300 height=50%')).toContain(
    'style="max-width:300px;aspect-ratio:auto;height:50%;"',
  )
  expect(render(`width='1" onmouseover="x'`)).not.toContain('style=')
})

test('a renderer whose setup failed tries again on the next render', async () => {
  let failures = 1
  const fences = new Proxy(
    {},
    {
      ownKeys: (target) => {
        if (failures-- > 0) throw new Error('setup failed')
        return Reflect.ownKeys(target)
      },
    },
  )
  const renderer = createRenderer({ fences })
  await expect(renderer.render('# A')).rejects.toThrow('setup failed')
  expect(await renderer.render('# A')).toBe('<h1 id="a">A</h1>')
})
