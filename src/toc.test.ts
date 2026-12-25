import { describe, test, expect } from 'vitest'
import { linkHeadings } from './heading-links.ts'
import { renderToHtml } from './parser.ts'
import { extractToc, findSection, slugify } from './toc.ts'

describe('extractToc', () => {
  test('extracts ATX headings with their line numbers', () => {
    const source = '# Title\n\nSome text\n\n## Sub'
    const entries = extractToc(source)
    expect(entries).toEqual([
      { level: 1, text: 'Title', id: 'title', line: 0 },
      { level: 2, text: 'Sub', id: 'sub', line: 4 },
    ])
  })

  test('extracts setext headings', () => {
    const source = 'Title\n=====\n\nSub\n---'
    const entries = extractToc(source)
    expect(entries).toEqual([
      { level: 1, text: 'Title', id: 'title', line: 0 },
      { level: 2, text: 'Sub', id: 'sub', line: 3 },
    ])
  })

  test('ignores headings inside code fences', () => {
    const source = '# Real\n\n```\n# Not a heading\n```'
    const entries = extractToc(source)
    expect(entries).toEqual([{ level: 1, text: 'Real', id: 'real', line: 0 }])
  })

  // The closing `---` of a frontmatter block sits under a line of YAML, which
  // reads exactly like a setext heading.
  test('ignores the frontmatter block', () => {
    const source = '---\ntitle: Notes\ntags: [a]\n---\n\n# Real\n'
    const entries = extractToc(source)
    expect(entries).toEqual([{ level: 1, text: 'Real', id: 'real', line: 5 }])
  })

  // A heading is not all text: the constructs in it render as fewer words than
  // they are written with, and the outline shows -- and is named by -- what a
  // reader sees.
  test('ignores headings inside an indented code block', () => {
    expect(extractToc('# Real\n\n    # Not a heading')).toEqual([
      { level: 1, text: 'Real', id: 'real', line: 0 },
    ])
  })

  test('reads a heading as the words it renders as', () => {
    expect(extractToc('## See [[Note]] now')[0]).toEqual({
      level: 2,
      text: 'See Note now',
      id: 'see-note-now',
      line: 0,
    })
  })

  test('a heading that named its own anchor keeps it', () => {
    expect(extractToc('## Books {#custom-id}')[0]).toEqual({
      level: 2,
      text: 'Books',
      id: 'custom-id',
      line: 0,
    })
  })

  test('a non-Latin heading still gets an anchor', () => {
    const entries = extractToc('# 日本語の見出し\n\n## Заголовок')
    expect(entries.map((entry) => entry.id)).toEqual([
      '日本語の見出し',
      'заголовок',
    ])
  })

  test('deduplicates ids', () => {
    const source = '# Same\n\n# Same'
    const entries = extractToc(source)
    expect(entries.map((entry) => entry.id)).toEqual(['same', 'same-1'])
  })
})

describe('slugify', () => {
  test.each([
    ['日本語の見出し', '日本語の見出し'],
    ['Заголовок', 'заголовок'],
    ['Café au lait', 'café-au-lait'],
    ['Grüße aus München', 'grüße-aus-münchen'],
    ['한국어 제목', '한국어-제목'],
  ])('%s slugs to %s', (text, expected) => {
    expect(slugify(text)).toBe(expected)
  })

  test('still strips punctuation and keeps ASCII words intact', () => {
    expect(slugify('Hello, World!')).toBe('hello-world')
    expect(slugify('snake_case heading')).toBe('snake_case-heading')
  })
})

describe('a heading reads as the words it renders as', () => {
  test.each([
    ['Books', 'Books'],
    ['See [[Note]] now', 'See Note now'],
    ['See [[People/James Clear|James]] now', 'See James now'],
    ['Gathered ![[Note]] up', 'Gathered up'],
    [
      'Read [the guide](https://example.test/a?b=c) first',
      'Read the guide first',
    ],
    ['Look ![tux](assets/tux.png) here', 'Look tux here'],
    // The marker is not text, so it is not part of the name either: the ref
    // that lands here is `[[Note#Heading]]`.
    ['Heading ^abc', 'Heading'],
    ['Books {#custom-id}', 'Books'],
    // A caret that is not a block marker is just a caret.
    ['2 ^ 8', '2 ^ 8'],
    ['Use `npm` {#npm}', 'Use npm'],
    ['Three $x^2$ & more', 'Three x^2 & more'],
    ['Fares &amp; <em>hours</em>', 'Fares & hours'],
    [':rocket: Launch', '🚀 Launch'],
    ['Note[^1]', 'Note'],
  ])('%s reads as %s', (raw, expected) => {
    expect(extractToc(`## ${raw}\n\n[^1]: A note.`)[0]!.text).toBe(expected)
  })
})

// The outline and the page are read by one parser, so each entry is a heading
// the page shows, with the id it has there.
describe('the outline matches the rendered page', () => {
  async function pageHeadings(source: string) {
    const { headings } = linkHeadings(await renderToHtml(source), {
      levels: [1, 2, 3, 4, 5, 6],
    })
    return headings.map(({ level, id, text }) => ({ level, id, text }))
  }
  const outline = (source: string) =>
    extractToc(source).map(({ level, id, text }) => ({ level, id, text }))

  test.each([
    ['a heading over two lines', 'First line\nsecond line\n---'],
    ['a list before a rule', '- item\n---\n\n## Real'],
    ['a quote before a rule', '> quote\n---\n\n## Real'],
    ['a hash line in an HTML block', '<div>\n# Not\n</div>\n\n## Real'],
    ['two headings naming one id', '## A {#x}\n\n## B {#x}\n\n## X'],
    ['a slug taken by a later id', '## X\n\n## B {#x}'],
    ['math, code and emphasis', '## $a<b$ and `c` and *d*'],
    ['Windows line endings', '# Title\r\n\r\n## Part\r\n'],
  ])('%s', async (_, source) => {
    expect(outline(source)).toEqual(await pageHeadings(source))
  })

  test('a heading in a quote, list or callout starts no section, yet keeps the id it has on the page', async () => {
    const source =
      '## Plain\n\n> ## Plain\n\n- ## Listed\n\n> [!note]\n> ## Called\n\n## Plain'
    expect(outline(source)).toEqual([
      { level: 2, id: 'plain', text: 'Plain' },
      { level: 2, id: 'plain-2', text: 'Plain' },
    ])
    expect((await pageHeadings(source)).map((heading) => heading.id)).toEqual([
      'plain',
      'plain-1',
      'listed',
      'called',
      'plain-2',
    ])
  })

  test('a heading over two lines reads as its words with a space between', () => {
    expect(extractToc('First line\nsecond line\n---')).toEqual([
      {
        level: 2,
        text: 'First line second line',
        id: 'first-line-second-line',
        line: 0,
      },
    ])
  })

  test('two headings naming one id get two ids', () => {
    expect(
      extractToc('## A {#x}\n\n## B {#x}\n\n## X').map((e) => e.id),
    ).toEqual(['x', 'x-1', 'x-2'])
  })

  test('Windows line endings keep the outline', () => {
    expect(extractToc('# Title\r\n\r\n## Part\r\n')).toEqual([
      { level: 1, text: 'Title', id: 'title', line: 0 },
      { level: 2, text: 'Part', id: 'part', line: 2 },
    ])
  })
})

test('a heading in a footnote keeps its claim on an id only when the note cites it', () => {
  const footnote = '[^a]: Aside\n\n    ## Part {#part}\n'
  const ids = (source: string) => extractToc(source).map(({ id }) => id)
  expect(ids(`Cited[^a].\n\n## Part\n\n${footnote}`)).toEqual(['part-1'])
  expect(ids(`Not cited.\n\n## Part\n\n${footnote}`)).toEqual(['part'])
})

describe('findSection', () => {
  const note =
    '# Top\n\n## Setup {#setup}\n\nSteps\n\n### Step\n\nOne\n\n## Use\n\nIt'

  test('a section runs to the next heading of its level', () => {
    expect(findSection(note, ['Setup'])).toEqual({ start: 2, end: 9 })
  })

  test('a heading is found by its words, in any case, with its id aside', () => {
    expect(findSection(note, ['setup'])).toEqual({ start: 2, end: 9 })
  })

  test('each heading names one under the one before', () => {
    expect(findSection(note, ['Setup', 'Step'])).toEqual({ start: 6, end: 9 })
    expect(findSection(note, ['Use', 'Step'])).toBeNull()
  })

  test('the last section runs to the end', () => {
    expect(findSection(note, ['Use'])).toEqual({ start: 10, end: 12 })
  })
})

test('repeated headings skip a numbered id another heading took', () => {
  expect(
    extractToc('## A-1\n\n## A\n\n## A\n\n## A').map(({ id }) => id),
  ).toEqual(['a-1', 'a', 'a-2', 'a-3'])
})
