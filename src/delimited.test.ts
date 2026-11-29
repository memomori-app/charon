import { describe, expect, test } from 'vitest'
import { parseDelimited } from './delimited.ts'

describe('parseDelimited', () => {
  test('a quoted field keeps its commas, line breaks and doubled quotes', () => {
    expect(
      parseDelimited(
        'name,note\r\n"Doe, Jane","said ""hi""\nthen left"\r\n',
        ',',
      ),
    ).toEqual([
      ['name', 'note'],
      ['Doe, Jane', 'said "hi"\nthen left'],
    ])
  })

  test('a byte order mark does not become part of the first header', () => {
    expect(
      parseDelimited(`${String.fromCharCode(0xfeff)}id,name\n1,a`, ',')[0],
    ).toEqual(['id', 'name'])
  })

  test('a trailing empty field survives but a trailing newline adds no row', () => {
    expect(parseDelimited('a,b,\n1,2,\n', ',')).toEqual([
      ['a', 'b', ''],
      ['1', '2', ''],
    ])
  })

  test('a quote inside an unquoted field is kept as text', () => {
    expect(parseDelimited('5" screen,ok', ',')).toEqual([['5" screen', 'ok']])
  })

  test('a tab delimiter leaves commas alone', () => {
    expect(parseDelimited('a,b\tc\n', '\t')).toEqual([['a,b', 'c']])
  })
})
