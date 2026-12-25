import { describe, expect, test } from 'vitest'
import { defaultLabel, parseImageSize, parseWikiTarget } from './wiki-target.ts'

describe('parseWikiTarget', () => {
  test('a bare path is the whole of it', () => {
    expect(parseWikiTarget('James Clear')).toMatchObject({
      path: 'James Clear',
      subpath: { kind: 'none' },
      display: null,
      size: null,
    })
  })

  test('the extension is kept, since only the resolver may drop it', () => {
    expect(parseWikiTarget('People/James Clear.md').path).toBe(
      'People/James Clear.md',
    )
  })

  test('what follows | is display text and does not touch the path', () => {
    expect(parseWikiTarget('James Clear|James')).toMatchObject({
      path: 'James Clear',
      display: 'James',
    })
  })

  test('a second | stays in the display text', () => {
    expect(parseWikiTarget('Note|a | b').display).toBe('a | b')
  })

  test('a # opens a heading path', () => {
    expect(parseWikiTarget('James Clear#Books')).toMatchObject({
      path: 'James Clear',
      subpath: { kind: 'heading', headings: ['Books'] },
      subpathText: 'Books',
    })
  })

  test('nested headings are the path down to the one meant', () => {
    expect(parseWikiTarget('Note#Parent#Child').subpath).toEqual({
      kind: 'heading',
      headings: ['Parent', 'Child'],
    })
  })

  test('a ^ opens a block id instead', () => {
    expect(parseWikiTarget('Note#^quote-of-the-day').subpath).toEqual({
      kind: 'block',
      id: 'quote-of-the-day',
    })
  })

  test('a block id is letters, numbers and dashes', () => {
    expect(parseWikiTarget('Note#^has spaces').subpath).toEqual({
      kind: 'invalid',
      text: '^has spaces',
    })
    expect(parseWikiTarget('Note#^a-1').subpath).toEqual({
      kind: 'block',
      id: 'a-1',
    })
  })

  test('no path at all is a place in the document holding the ref', () => {
    expect(parseWikiTarget('#Introduction')).toMatchObject({
      path: '',
      subpath: { kind: 'heading', headings: ['Introduction'] },
    })
    expect(parseWikiTarget('#^local-block').path).toBe('')
  })

  test('a heading and a display text travel together', () => {
    expect(parseWikiTarget('James Clear#Books|Books section')).toMatchObject({
      path: 'James Clear',
      subpath: { kind: 'heading', headings: ['Books'] },
      display: 'Books section',
    })
  })
})

describe('parseImageSize', () => {
  test('a number alone is a width', () => {
    expect(parseImageSize('300')).toEqual({ width: 300, height: null })
  })

  test('WxH is both', () => {
    expect(parseImageSize('640x480')).toEqual({ width: 640, height: 480 })
  })

  test('anything else is text', () => {
    for (const value of ['Custom label', '300 x 200', '30.5', 'x200', '']) {
      expect(parseImageSize(value)).toBeNull()
    }
  })
})

describe('defaultLabel', () => {
  test('is the file name when the ref says nothing else', () => {
    expect(
      defaultLabel('James Clear.md', parseWikiTarget('People/James Clear')),
    ).toBe('James Clear.md')
  })

  test('names the place after the file', () => {
    expect(
      defaultLabel('James Clear.md', parseWikiTarget('James Clear#Books')),
    ).toBe('James Clear.md > Books')
  })

  test('is the place alone when the file is this one', () => {
    expect(defaultLabel('', parseWikiTarget('#Introduction'))).toBe(
      'Introduction',
    )
    expect(defaultLabel('', parseWikiTarget('#^local-block'))).toBe(
      '^local-block',
    )
  })
})

describe('the order the grammar reads in', () => {
  test('the target ends at the first |, so a # after it is display text', () => {
    expect(parseWikiTarget('Note|alias#Heading')).toMatchObject({
      path: 'Note',
      subpath: { kind: 'none' },
      display: 'alias#Heading',
    })
  })

  test('a lone # names no place', () => {
    expect(parseWikiTarget('Note#')).toMatchObject({
      path: 'Note',
      subpath: { kind: 'none' },
    })
  })

  test('a lone ^ is not a block id', () => {
    expect(parseWikiTarget('Note#^').subpath.kind).toBe('invalid')
  })

  test('empty headings between hashes are dropped', () => {
    expect(parseWikiTarget('Note#A##B').subpath).toEqual({
      kind: 'heading',
      headings: ['A', 'B'],
    })
  })

  test('space around every part is not part of it', () => {
    expect(parseWikiTarget('  Note  #  Books  |  James  ')).toMatchObject({
      path: 'Note',
      subpathText: 'Books',
      display: 'James',
    })
  })

  test('an empty or blank display text is no display text', () => {
    expect(parseWikiTarget('Note|').display).toBeNull()
    expect(parseWikiTarget('Note|   ').display).toBeNull()
  })

  test('a path is kept exactly as written, since only the resolver reads it', () => {
    for (const path of ['./Note', '../Note', '/Note', 'a//b', 'Note/']) {
      expect(parseWikiTarget(path).path).toBe(path)
    }
  })

  test('a size is read off the display text, so |300 is both and the renderer picks', () => {
    expect(parseWikiTarget('photo.png|300')).toMatchObject({
      display: '300',
      size: { width: 300, height: null },
    })
    expect(parseWikiTarget('photo.png| 300 ').size).toEqual({
      width: 300,
      height: null,
    })
    expect(parseWikiTarget('photo.png|0').size).toEqual({
      width: 0,
      height: null,
    })
  })

  test('a size only reads as one when it is one', () => {
    for (const value of ['300px', '300X200', '300x', '-300', '300.5', '1e3']) {
      expect(parseWikiTarget(`photo.png|${value}`).size).toBeNull()
      expect(parseWikiTarget(`photo.png|${value}`).display).toBe(value)
    }
  })
})
