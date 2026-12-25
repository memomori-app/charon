import { describe, expect, test } from 'vitest'
import { stripComments } from './comments.ts'
import { createSyntax } from './markdown.ts'
import { noteTags } from './tags.ts'

describe('stripComments', () => {
  const strip = (source: string) => stripComments(source, createSyntax())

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

test('a comment after a list that opens with a fence stays hidden', () => {
  expect(noteTags('- ```\n  code\n  ```\n\n%% #hidden %% #real')).toEqual([
    'real',
  ])
})

test('percent signs in indented code and math stay', () => {
  const md = createSyntax()
  for (const source of ['    a %% b %% c', '$$\na %% b %% c\n$$'])
    expect(stripComments(source, md)).toBe(source)
})

test('what a comment leaves behind decides how the lines after it read', () => {
  const md = createSyntax()
  expect(stripComments('``` %%x%%\n%% kept %%\n```\na %%b%%', md)).toBe(
    '``` %%x%%\n%% kept %%\n```\na ',
  )
  expect(stripComments('%%a%%```\n%% kept %%\n```\na %%b%%', md)).toBe(
    '```\n%% kept %%\n```\na ',
  )
  expect(stripComments('text %%\n%%\n    code %% kept %%', md)).toBe(
    'text \n\n    code %% kept %%',
  )
})
