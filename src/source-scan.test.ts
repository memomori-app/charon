import { expect, test } from 'vitest'
import { proseSegments } from './source-scan.ts'

test('prose is what lies outside code and math, with its place in the source', () => {
  expect(
    proseSegments(
      'a `code` b\n\n```\nfenced\n```\n\n$$\nx\n$$\n\n> two `x\n> y` end',
    ),
  ).toEqual([
    { line: 0, from: 0, text: 'a ' },
    { line: 0, from: 8, text: ' b' },
    { line: 10, from: 0, text: '> two ' },
    { line: 11, from: 4, text: ' end' },
  ])
})

test('an escaped backtick opens no code span, but closes one', () => {
  expect(proseSegments('`a\\` b')).toEqual([{ line: 0, from: 4, text: ' b' }])
  expect(proseSegments('\\`a [[b]]`')).toEqual([
    { line: 0, from: 0, text: '\\`a [[b]]`' },
  ])
})
