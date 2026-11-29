import { describe, test, expect } from 'vitest'
import { extractToc, headingLabel, slugify } from './toc.ts'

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

describe('headingLabel', () => {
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
  ])('%s reads as %s', (raw, expected) => {
    expect(headingLabel(raw)).toBe(expected)
  })
})
