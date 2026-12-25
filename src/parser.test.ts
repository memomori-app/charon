import { describe, test, expect } from 'vitest'
import { createMarkdown, createRenderer, parseYouTubeId } from './parser.ts'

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
