import { describe, expect, test } from 'vitest'
import { escapeHtml } from './escape-html.ts'
import { createRenderer, renderToHtml } from './parser.ts'
import { renderCode } from './render-code.ts'
import { renderStaticPage } from './static-page.ts'

function codeText(html: string): string | undefined {
  return html
    .match(/<code[^>]*>([\s\S]*?)<\/code>/)?.[1]
    .replace(/<span[^>]*>|<\/span>/g, '')
}

describe('renderCode', () => {
  test.each(['ts', 'typescript', 'js', 'javascript', 'python', 'py'])(
    'highlights %s without loading a language first',
    (lang) => {
      const value =
        lang === 'python' || lang === 'py'
          ? 'def hello():\n    return 42\n'
          : 'function hello() { return 42 }\n'
      const html = renderCode({ value, lang })
      expect(html).toContain('th-keyword')
      expect(codeText(html)).toBe(value)
    },
  )

  test.each([undefined, 'text', 'unknown-language', 'rust'])(
    'keeps unhighlighted %s code readable and escaped',
    (lang) => {
      const html = renderCode({
        value: '<script>alert(1)</script> & <tag>\n',
        lang,
      })
      expect(html).not.toContain('<script>')
      expect(codeText(html)).toBe(
        '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &lt;tag&gt;\n',
      )
    },
  )

  test('keeps diff annotation comments and trailing whitespace in copied code', () => {
    const value = 'const value = 1 // [!code ++]\n\n'
    const html = renderCode({ value, lang: 'ts' })
    expect(html.match(/<pre\b/g)).toHaveLength(1)
    expect(html.match(/<code\b/g)).toHaveLength(1)
    expect(codeText(html)).toBe(value)
    expect(html).toContain(
      '</code><button class="copy-button" type="button" aria-label="Copy code">',
    )
    expect(html.match(/<button\b/g)).toHaveLength(1)
  })

  test('a gotmpl fence colors actions and splits the HTML around them', () => {
    const value =
      '<a href="{{ $.base }}/{{ .slug }}">{{- range .items | len }}{{ "}}" }}{{ end -}}</a>{{/* note */}}\n'
    const html = renderCode({ value, lang: 'gotmpl' })
    expect(codeText(html)).toBe(escapeHtml(value))
    expect(html).toContain('<span class="th-token th-tag">a</span>')
    expect(html).toContain('<span class="th-token th-variable">$</span>')
    expect(html).toContain('<span class="th-token th-property">.base</span>')
    expect(html).toContain('<span class="th-token th-keyword">range</span>')
    expect(html).toContain('<span class="th-token th-function">len</span>')
    expect(html).toContain('<span class="th-token th-operator">|</span>')
    expect(html).toContain(
      '<span class="th-token th-string">&quot;}}&quot;</span>',
    )
    expect(html).toContain('<span class="th-token th-meta"> -}}</span>')
    expect(html).toContain(
      '<span class="th-token th-comment">{{/* note */}}</span>',
    )
  })

  test('escapes the authored language in attributes', () => {
    const html = renderCode({
      value: 'value',
      lang: '"><img src=x onerror=alert(1)>',
    })
    expect(html).not.toContain('<img')
    expect(codeText(html)).toBe('value')
  })

  test('encodes Mermaid source for the diagram renderer', () => {
    const value = 'graph LR\n  A[日本語] --> B'
    const html = renderCode({ value, lang: 'mermaid' })
    expect(html).toContain('class="mermaid"')
    expect(html).not.toContain('copy-button')
    const encoded = html.match(/data-content="([^"]+)"/)?.[1]
    expect(encoded).toBeDefined()
    const bytes = Uint8Array.from(atob(encoded!), (char) => char.charCodeAt(0))
    expect(new TextDecoder().decode(bytes)).toBe(value)
  })

  test('omits an empty Mermaid fence', () => {
    expect(renderCode({ value: '\n  ', lang: 'mermaid' })).toBe('')
  })

  test('a csv fence becomes a table whose short rows are padded and whose cells are escaped', () => {
    const html = renderCode({
      value: 'name,note\n"Doe, Jane",<b>hi</b>\nsolo\n',
      lang: 'csv',
    })

    expect(html).toBe(
      '<table><thead><tr><th>name</th><th>note</th></tr></thead><tbody><tr><td>Doe, Jane</td><td>&lt;b&gt;hi&lt;/b&gt;</td></tr><tr><td>solo</td><td></td></tr></tbody></table>',
    )
    expect(renderCode({ value: '', lang: 'csv' })).toContain('<pre')
  })

  test('a csv column of numbers lines up on the right, blanks aside, and one of dates does not', () => {
    const html = renderCode({
      value: 'day,yen,left\n2027-01-02,"¥1,200",-3.5%\n2027-01-03,,4\n',
      lang: 'csv',
    })

    expect(html).toContain(
      '<th>day</th><th style="text-align:right">yen</th><th style="text-align:right">left</th>',
    )
    expect(html).toContain('<td>2027-01-02</td>')
  })

  test('a csv fence with more rows than a call takes arguments still renders its table', () => {
    const value = `n\n${'1\n'.repeat(200_000)}`

    expect(renderCode({ value, lang: 'csv' })).toMatch(/^<table>/)
  })

  test('a tsv fence becomes a table split on tabs, so commas stay inside their cells', () => {
    const html = renderCode({
      value: 'city\tnote\nTokyo\tbig, busy\n',
      lang: 'tsv',
    })

    expect(html).toBe(
      '<table><thead><tr><th>city</th><th>note</th></tr></thead><tbody><tr><td>Tokyo</td><td>big, busy</td></tr></tbody></table>',
    )
  })

  test('a geojson fence carries its source for the map and keeps the code as the fallback', () => {
    const value = '{"type":"Point","coordinates":[138.7,35.3]}\n'
    const html = renderCode({ value, lang: 'geojson' })
    const slot = new DOMParser()
      .parseFromString(html, 'text/html')
      .querySelector<HTMLElement>('.geojson-map')

    expect(atob(slot?.dataset.content ?? '')).toBe(value.trim())
    expect(slot?.querySelector('pre code .th-token')).not.toBeNull()
  })
})

test('a fence renderer claims its language, hands a block back with undefined, and null turns a built-in off', async () => {
  const renderer = createRenderer({
    fences: {
      poem: (block, { highlight }) =>
        block.meta === 'plain'
          ? undefined
          : `<div class="poem">${highlight(block)}</div>`,
      mermaid: null,
    },
  })
  const html = await renderer.render(
    '```poem\nroses\n```\n\n```poem plain\nviolets\n```\n\n```mermaid\ngraph TD\n```\n\n```constructor\nx\n```',
  )
  const page = new DOMParser().parseFromString(html, 'text/html')
  expect(page.querySelector('.poem pre code')?.textContent).toBe('roses\n')
  expect(page.querySelectorAll('.poem')).toHaveLength(1)
  expect(page.querySelector('[data-lang="poem"]:not(.poem pre)')).not.toBeNull()
  expect(page.querySelector('.mermaid')).toBeNull()
  expect(page.querySelector('[data-lang="mermaid"]')).not.toBeNull()
  expect(
    page.querySelector('[data-lang="constructor"] code')?.textContent,
  ).toBe('x\n')
  expect(await renderToHtml('```poem\nroses\n```')).not.toContain(
    'class="poem"',
  )
})

test('a renderer passed to a static page reaches its examples and embedded notes', async () => {
  const renderer = createRenderer({
    fences: { poem: () => '<div class="poem"></div>' },
  })
  const { html } = await renderStaticPage(
    '```poem\n```\n\n````example\n```poem\n```\n````\n\n![[Verse]]',
    {
      renderer,
      examples: true,
      assets: {
        url: '/a',
        has: () => true,
        read: (name) => (name === 'Verse.md' ? '```poem\n```' : undefined),
      },
    },
  )
  expect(html.match(/class="poem"/g)).toHaveLength(3)
})
