import { describe, expect, test } from 'vitest'
import {
  fenceMask,
  fencedBlocks,
  splitCodeSpans,
  stripComments,
} from './source-scan.ts'

function masked(source: string): string[] {
  const lines = source.split('\n')
  return lines.filter((_line, i) => fenceMask(lines)[i])
}

describe('fenceMask', () => {
  test('covers a fence, its delimiters included', () => {
    expect(masked('a\n```\ncode\n```\nb')).toEqual(['```', 'code', '```'])
  })

  test('reads tildes as well as backticks', () => {
    expect(masked('a\n~~~\ncode\n~~~\nb')).toEqual(['~~~', 'code', '~~~'])
  })

  test('a fence of one kind does not close one of the other', () => {
    expect(masked('```\n~~~\nstill code\n```')).toEqual([
      '```',
      '~~~',
      'still code',
      '```',
    ])
  })

  test('a longer delimiter closes a shorter fence', () => {
    expect(masked('```\ncode\n`````')).toEqual(['```', 'code', '`````'])
  })

  test('a shorter one does not close a longer fence', () => {
    expect(masked('````\n```\nstill code\n````')).toEqual([
      '````',
      '```',
      'still code',
      '````',
    ])
  })

  test('a fence that never closes runs to the end', () => {
    expect(masked('a\n```\ncode\nmore')).toEqual(['```', 'code', 'more'])
  })

  test('an indented fence is still a fence', () => {
    expect(masked('- item\n  ```\n  code\n  ```')).toEqual([
      '  ```',
      '  code',
      '  ```',
    ])
  })

  test('so is a quoted one', () => {
    expect(masked('> ```\n> code\n> ```')).toEqual(['> ```', '> code', '> ```'])
  })

  test('two backticks are not a fence', () => {
    expect(masked('``\nnot code\n``')).toEqual([])
  })

  test('an empty document has nothing in it', () => {
    expect(fenceMask([])).toEqual([])
    expect(fenceMask([''])).toEqual([false])
  })
})

describe('splitCodeSpans', () => {
  function spans(line: string): string[] {
    return splitCodeSpans(line)
      .filter((segment) => segment.code)
      .map((segment) => segment.text)
  }

  test('a line with no backticks is one plain segment', () => {
    expect(splitCodeSpans('plain [[Note]]')).toEqual([
      { text: 'plain [[Note]]', code: false },
    ])
  })

  test('finds a span and keeps the text around it', () => {
    expect(splitCodeSpans('type `[[Note]]` to link')).toEqual([
      { text: 'type ', code: false },
      { text: '`[[Note]]`', code: true },
      { text: ' to link', code: false },
    ])
  })

  test('finds every span on the line', () => {
    expect(spans('`one` and `two` and `three`')).toEqual([
      '`one`',
      '`two`',
      '`three`',
    ])
  })

  test('a run is closed by a run of the same length', () => {
    expect(spans('``a `b` c``')).toEqual(['``a `b` c``'])
  })

  test('a shorter run inside a longer one is content', () => {
    expect(spans('``[[a]] ` [[b]]``')).toEqual(['``[[a]] ` [[b]]``'])
  })

  test('a run that never closes is ordinary text', () => {
    expect(spans('`[[Note]] unclosed')).toEqual([])
    expect(splitCodeSpans('`[[Note]] unclosed')).toEqual([
      { text: '`[[Note]] unclosed', code: false },
    ])
  })

  test('a lone pair of backticks with nothing between them still closes', () => {
    expect(spans('a `` b')).toEqual([])
  })

  test('the whole line can be code', () => {
    expect(splitCodeSpans('`[[Note]]`')).toEqual([
      { text: '`[[Note]]`', code: true },
    ])
  })

  test('rejoining the segments gives the line back', () => {
    for (const line of [
      '',
      'plain',
      '`a`',
      'x `a` y `b` z',
      '``a `b` c`` d',
      '`unclosed',
      '`` ``` ``',
    ]) {
      expect(
        splitCodeSpans(line)
          .map((segment) => segment.text)
          .join(''),
      ).toBe(line)
    }
  })
})

describe('stripComments', () => {
  const strip = (source: string) => stripComments(source.split('\n')).join('\n')

  test('text between two %% on one line is removed', () => {
    expect(strip('Pack %%the red one%% a bag.')).toBe('Pack  a bag.')
    expect(strip('%%a%% keep %%b%%')).toBe(' keep ')
  })

  test('a comment across lines empties them and keeps the line count', () => {
    expect(strip('one\n%%\n# hidden\n[[link]]\n%%\ntwo')).toBe(
      'one\n\n\n\n\ntwo',
    )
    expect(strip('a %%start\nmiddle\nend%% b')).toBe('a \n\n b')
  })

  test('a %% with no partner stays as written', () => {
    expect(strip('100%% sure\nnext line')).toBe('100%% sure\nnext line')
    expect(strip('%%a%% and 50%% off')).toBe(' and 50%% off')
  })

  test('code and escaped marks do not open a comment', () => {
    expect(strip('```\n%% x %%\n```')).toBe('```\n%% x %%\n```')
    expect(strip('\\%% not \\%% hidden')).toBe('\\%% not \\%% hidden')
    expect(strip('`%%` and `%%`')).toBe('`%%` and `%%`')
  })

  test('a fence inside a comment is hidden with it', () => {
    expect(strip('%%\n```js\ncode\n```\n%%\nafter')).toBe('\n\n\n\n\nafter')
  })
})

test('a fence with info opens a block but never closes one, as in CommonMark', () => {
  const lines = ['```', '```js', 'code', '```', '# after']
  expect(fenceMask(lines)).toEqual([true, true, true, true, false])
  expect(fencedBlocks(['````', '```', '````'])).toEqual([
    { start: 0, end: 2, closed: true, fence: '````', info: '' },
  ])
  expect(fencedBlocks(['> ```ts', '> x'])).toEqual([
    { start: 0, end: 2, closed: false, fence: '```', info: 'ts' },
  ])
})
