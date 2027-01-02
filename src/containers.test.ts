import { describe, expect, test } from 'vitest'
import { findUnknownOptions } from './container-options.ts'
import {
  containerLine,
  tidyContainerLine,
  type Containers,
} from './containers.ts'
import { escapeHtml } from './html.ts'
import { createRenderer, createSyntax, renderToHtml } from './parser.ts'
import { sliceSubpath } from './subpath.ts'
import { noteTags } from './tags.ts'
import { extractToc, findSection } from './toc.ts'

const containers: Containers = {
  grid: {
    part: {
      name: 'col',
      draw: ({ parent, options }) => ({
        attributes: {
          class: 'column',
          'data-of': `${parent!.parts.length}`,
          title: options.title,
        },
      }),
    },
    draw: ({ parts, blockCount }) => ({
      attributes: { class: `grid-${parts.length}-${blockCount}` },
      before: '<div class="cells">',
      after: '</div>',
    }),
  },
  steps: { part: { name: 'step' } },
  note: {
    draw: ({ options }) => ({
      tag: 'blockquote',
      before: `<p>${escapeHtml(options.title ?? 'Note')}</p>`,
    }),
  },
}
const renderer = createRenderer({ containers })
const { render } = renderer

async function draw(source: string): Promise<HTMLElement> {
  const el = document.createElement('article')
  el.innerHTML = await render(source)
  return el
}

const grid = (...columns: string[]) =>
  ['::: grid', ...columns.map((text) => `::: col\n${text}\n:::`), ':::'].join(
    '\n',
  )

describe('reading `:::` lines', () => {
  test('three colons at every level nest, and a bare ::: closes the innermost', async () => {
    const el = await draw(
      `::: steps\n::: step\n${grid('a', 'b')}\n:::\n:::\n\nAfter`,
    )
    expect(el.querySelectorAll('[data-container=step] .column')).toHaveLength(2)
    expect(el.lastElementChild!.outerHTML).toBe('<p>After</p>')
  })

  test('extra colons mean nothing', async () => {
    const plain = grid('a', 'b')
    const long = plain
      .replace('::: grid', ':::::: grid')
      .replace(/:::$/, '::::')
    expect(await render(long)).toBe(await render(plain))
  })

  test.each([
    ['a list', '- one\n- two'],
    ['a table', '| a |\n| --- |\n| 1 |'],
    ['a quote', '> said'],
  ])('a ::: right after %s ends the part', async (_, text) => {
    const el = await draw(grid(text, 'b'))
    expect(el.querySelectorAll('.column')).toHaveLength(2)
    expect(el.textContent).not.toContain(':::')
  })

  test('a ::: in a code block or a list item belongs to that', async () => {
    const el = await draw(
      grid('```\n:::\n```', '- ::: grid\n  ::: col\n  deep\n  :::\n  :::'),
    )
    expect(
      el.querySelectorAll(':scope > .grid-2-2 > .cells > .column'),
    ).toHaveLength(2)
    expect(el.querySelector('pre')!.textContent).toContain(':::')
    expect(el.querySelectorAll('li .column')).toHaveLength(1)
  })

  test('a name no one gave stays text, and does not close a part early', async () => {
    const other = '::: tip\nx\n:::'
    expect(await render(other)).toBe(`<p>${other}</p>`)
    expect(await render('::: toString\nx\n:::')).toContain('::: toString')
    const el = await draw(grid(':::tip Read this\nx\n:::\n\nstill here', 'b'))
    expect(el.querySelector('.column')!.textContent).toContain('still here')
  })

  test('an app adds to the built-in containers, replaces one and turns one off', async () => {
    const source = '::: grid\na\n:::\n\n::: spoiler\nb\n:::\n\n::: tabs\nc\n:::'
    expect(await renderToHtml(source)).toContain('layout-grid')
    const html = await createRenderer({
      containers: { ...containers, tabs: null },
    }).render(source)
    expect(html).toContain('class="grid-0-1"')
    expect(html).toContain('layout-spoiler')
    expect(html).toContain('<p>::: tabs')
  })

  test('a part outside its block is text', async () => {
    expect(await render('::: col\nx\n:::')).toContain('::: col')
    expect(await render('::: grid\n::: step\nx\n:::\n:::')).toContain(
      '::: step',
    )
  })

  test('a block without its closing line runs to the end of what holds it', async () => {
    const el = await draw('::: grid\n::: col\na\n\n# b')
    expect(el.querySelector('.column h1')!.textContent).toBe('b')
  })

  test('thousands of unclosed blocks do not hang the page', async () => {
    const started = performance.now()
    await render('::: grid\n::: col\n'.repeat(5000))
    expect(performance.now() - started).toBeLessThan(2000)
  })

  test('containerLine reads one line', () => {
    expect(containerLine(':::')).toEqual({ kind: 'close' })
    expect(containerLine('::: Grid {gap=large}')).toEqual({
      kind: 'open',
      name: 'grid',
      options: { gap: 'large' },
    })
    expect(
      containerLine(`::: step {title="Say \\"hi\\"" note='a b' done}`),
    ).toMatchObject({
      options: { title: 'Say "hi"', note: 'a b', done: 'true' },
    })
    expect(containerLine(`::: step title="A {b}" done note='a b'`)).toEqual(
      containerLine(`::: step {title="A {b}" done note='a b'}`),
    )
    expect(containerLine('::: tab Food')).toMatchObject({
      options: { food: 'true' },
    })
  })
})

test.each([
  ['::: grid {col=2 gap="large"}', '::: grid col="2" gap="large"'],
  [
    ':::step { title="Say \\"hi\\"" done }',
    ':::step title="Say \\"hi\\"" done="true"',
  ],
  ['::: tab open', '::: tab open="true"'],
  ['::: tab Food open', '::: tab Food open'],
  ['::: step The best title', '::: step The best title'],
  ['::: step {title}', '::: step {title}'],
  [`::: step title='C:\\new "x"'`, '::: step title="C:\\new \\"x\\""'],
  ["::: tab What's new", "::: tab What's new"],
  ['::: tab title="Low tide', '::: tab title="Low tide'],
  ['::: card {a=1}', '::: card {a=1}'],
  ['::: grid', '::: grid'],
  [':::', ':::'],
])('tidyContainerLine writes %s as %s', (line, tidy) => {
  expect(tidyContainerLine(line)).toBe(tidy)
})

describe('drawing', () => {
  test('a block and its parts know each other', async () => {
    const el = await draw(
      '::: grid\n::: col {title="<b>"}\na\n:::\n::: col\nb\n:::\n\nloose\n:::',
    )
    expect(el.querySelector('.grid-2-3 > .cells')).not.toBeNull()
    const columns = [...el.querySelectorAll<HTMLElement>('.column')]
    expect(columns.map(({ title }) => title)).toEqual(['<b>', ''])
    expect(columns.map(({ dataset }) => dataset.of)).toEqual(['2', '2'])
  })

  test('attributes take true, false and numbers', async () => {
    const html = await createRenderer({
      containers: {
        card: { draw: () => ({ attributes: { a: true, b: false, c: 2 } }) },
      },
    }).render('::: card\na\n:::')
    expect(html).toContain('<div data-container="card" a="" c="2">')
  })

  test('a name that no note can write, and a drawing that fails, say which', async () => {
    expect(() => createSyntax({ containers: { Card: {} } })).toThrow('Card')
    const { render } = createRenderer({
      containers: {
        card: { draw: ({ options }) => ({ before: options.title!.trim() }) },
      },
    })
    await expect(render('::: card\na\n:::')).rejects.toThrow('::: card')
  })

  test('an undefined container changes nothing', async () => {
    const source = '::: grid\na\n:::'
    expect(
      await createRenderer({ containers: { grid: undefined } }).render(source),
    ).toBe(await renderToHtml(source))
  })

  test('a container without a drawing is a named div', async () => {
    expect(await render('::: steps\n*a*\n:::')).toBe(
      '<div data-container="steps">\n<p><em>a</em></p>\n</div>',
    )
  })
})

test('a name is the part of the container around it, and the block elsewhere', async () => {
  const owner = (name: string) => ({
    draw: () => ({ attributes: { 'data-owner': name } }),
  })
  const { render } = createRenderer({
    containers: {
      foo: { part: { name: 'item', ...owner('foo') } },
      bar: { part: { name: 'item', ...owner('bar') } },
      baz: {},
      item: owner('block'),
    },
  })
  const item = '::: item\nx\n:::'
  const el = document.createElement('div')
  el.innerHTML = await render(
    [
      ...['foo', 'bar', 'baz'].map((name) => `::: ${name}\n${item}\n:::`),
      item,
      `::: foo\n::: item\n${item}\n:::\n:::`,
    ].join('\n\n'),
  )
  expect(
    [...el.querySelectorAll('[data-owner]')].map(
      (it) => (it as HTMLElement).dataset.owner,
    ),
  ).toEqual(['foo', 'bar', 'block', 'block', 'foo', 'block'])
})

describe('unknown options', () => {
  test('are found where they are written, in blocks and parts', () => {
    const source = [
      '---',
      'a: 1',
      '---',
      '> ::: grid {gap=cols title="cols" Cols=2}',
      '> ::: col {span=2 done}',
      '> :::',
      '> :::',
      '::: spoiler {titel="x"}',
      ':::',
      '::: accordion {single}',
      '::: panel {title=A open grow}',
      ':::',
      ':::',
    ].join('\n')
    const lines = source.split('\n')
    const found = findUnknownOptions(source)
    expect(
      found.map(({ container, line, from, to }) => [
        container,
        line,
        lines[line]!.slice(from, to),
      ]),
    ).toEqual([
      ['grid', 3, 'title'],
      ['grid', 3, 'Cols'],
      ['col', 4, 'done'],
      ['spoiler', 7, 'titel'],
      ['panel', 10, 'grow'],
    ])
    expect(found[1]!.known).toEqual(['col', 'gap', 'align'])
  })

  test('text after the name is no option, in any script', () => {
    const source = '> ::: tabs\n> ::: tab ごはん title="x"\n> :::\n> :::'
    const [found, ...others] = findUnknownOptions(source)
    expect(others).toEqual([])
    expect(source.split('\n')[1]!.slice(found!.from, found!.to)).toBe('ごはん')
  })

  test('a word that needs a value is found, and does nothing', async () => {
    const source = '::: steps\n::: step title="A" the best title done\n:::\n:::'
    expect(
      findUnknownOptions(source).map(({ option, from, needsValue }) => [
        option,
        from,
        needsValue,
      ]),
    ).toEqual([
      ['the', 19, undefined],
      ['best', 23, undefined],
      ['title', 28, true],
    ])
    const html = await renderToHtml(source)
    expect(html).toContain('data-option="title">A<')
    expect(html).toContain('data-done')
    expect(
      await renderToHtml('::: steps\n::: step The best title\n:::\n:::'),
    ).not.toContain('data-option')
  })

  test('a container without a list takes any', () => {
    expect(
      findUnknownOptions('::: card {a}\n:::\n::: tag {a b}\n:::', {
        containers: { card: {}, tag: { options: ['a'] } },
      }).map(({ option }) => option),
    ).toEqual(['b'])
  })
})

describe('parts of a note', () => {
  const source = [
    '## Trails',
    '::: grid',
    '::: col',
    '## Yoshida',
    'Huts ^huts',
    ':::',
    '::: col',
    '### Gotemba',
    'Quiet',
    ':::',
    ':::',
    '',
    'Same section',
    '## Food',
  ].join('\n')

  test('headings in a container are in the outline, ones in a quote are not', () => {
    const outline = (text: string) =>
      extractToc(text, renderer).map((entry) => entry.text)
    expect(outline(`${source}\n> ## Quoted`)).toEqual([
      'Trails',
      'Yoshida',
      'Gotemba',
      'Food',
    ])
    expect(outline(grid('> # Quoted'))).toEqual([])
    expect(outline('::: note\n# A\n:::')).toEqual([])
  })

  test('a section holds whole containers, and stays in the part it starts in', () => {
    const find = (heading: string) =>
      findSection(source, [heading], { containers })
    expect(find('Trails')).toEqual({ start: 0, end: 12 })
    expect(find('Yoshida')).toEqual({ start: 3, end: 4 })
    expect(find('Gotemba')).toEqual({ start: 7, end: 8 })
  })

  test('a section in a part without its closing line keeps its last line', () => {
    expect(
      findSection('::: grid\n::: col\n# A\nlast', ['A'], { containers }),
    ).toEqual({ start: 2, end: 3 })
  })

  test('a block id and a tag are found inside, but not in an option', () => {
    expect(
      sliceSubpath(source, { kind: 'block', id: 'huts' }, { containers }),
    ).toBe('Huts ^huts')
    expect(
      noteTags('::: note {title="#no"}\n#yes\n:::', { containers }),
    ).toEqual(['yes'])
  })
})
