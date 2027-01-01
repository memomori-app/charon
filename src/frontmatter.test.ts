import { describe, expect, test } from 'vitest'
import {
  frontmatterFields,
  parseFrontmatter,
  stripFrontmatter,
  textField,
} from './frontmatter.ts'

describe('parseFrontmatter', () => {
  test('returns the raw block and the 0-based line of the closing fence', () => {
    expect(parseFrontmatter('---\ntitle: A\ntags: [x]\n---\nbody')).toEqual({
      raw: 'title: A\ntags: [x]',
      endLine: 3,
    })
  })

  test('closes on the first fence, leaving later ones in the body', () => {
    expect(parseFrontmatter('---\na: 1\n---\nbody\n---\nmore')).toEqual({
      raw: 'a: 1',
      endLine: 2,
    })
  })

  test('handles an empty block', () => {
    expect(parseFrontmatter('---\n---\nbody')).toEqual({ raw: '', endLine: 1 })
  })

  test('requires the fence on the very first line', () => {
    expect(parseFrontmatter('\n---\na: 1\n---')).toBe(null)
    expect(parseFrontmatter('# Title\n---\na: 1\n---')).toBe(null)
    expect(parseFrontmatter('body only')).toBe(null)
    expect(parseFrontmatter('')).toBe(null)
  })

  test('returns null when the block is never closed', () => {
    expect(parseFrontmatter('---\ntitle: A\nbody')).toBe(null)
    expect(parseFrontmatter('---')).toBe(null)
  })

  test('the fences must be exactly three dashes with no padding', () => {
    expect(parseFrontmatter('--- \na: 1\n---')).toBe(null)
    expect(parseFrontmatter('----\na: 1\n----')).toBe(null)
    expect(parseFrontmatter('---\na: 1\n--- \nbody')).toBe(null)
  })

  test('reads the fences of a CRLF document', () => {
    expect(parseFrontmatter('---\r\na: 1\r\n---\r\nbody')).toEqual({
      raw: 'a: 1\r',
      endLine: 2,
    })
    expect(stripFrontmatter('---\r\na: 1\r\n---\r\n# Body')).toBe(
      '\n\n\n# Body',
    )
  })

  test('keeps blank lines and indentation inside the block', () => {
    expect(parseFrontmatter('---\na: 1\n\n  b: 2\n---')).toEqual({
      raw: 'a: 1\n\n  b: 2',
      endLine: 4,
    })
  })
})

describe('stripFrontmatter', () => {
  test('blanks the block, leaving the body on the lines it started on', () => {
    expect(stripFrontmatter('---\ntitle: A\n---\n# Body')).toBe('\n\n\n# Body')
  })

  test('leaves a document without a block untouched', () => {
    expect(stripFrontmatter('# Body\n\n---\na: 1\n---')).toBe(
      '# Body\n\n---\na: 1\n---',
    )
  })

  test('a document that is only a block renders to nothing', () => {
    expect(stripFrontmatter('---\na: 1\n---')).toBe('\n\n')
  })
})

test('fields come from a YAML mapping, and YAML that does not parse throws', () => {
  expect(frontmatterFields('---\ntitle: Hi\ntags: [a]\n---\nBody')).toEqual({
    title: 'Hi',
    tags: ['a'],
  })
  expect(frontmatterFields('No frontmatter')).toEqual({})
  expect(frontmatterFields('---\n- a list\n---\n')).toEqual({})
  expect(() => frontmatterFields('---\ntitle: [\n---\n')).toThrow(
    'bad frontmatter:',
  )
})

test('broken YAML names the line of the file it is on', () => {
  expect(() => frontmatterFields('---\ntitle: Hi\ntags: [\n---\n')).toThrow(
    /at line 3, column 8/,
  )
})

test('a text field is a trimmed string or a number, and nothing when empty', () => {
  expect(textField('  Hi ')).toBe('Hi')
  expect(textField(2026)).toBe('2026')
  expect(textField('  ')).toBeUndefined()
  expect(textField(['a'])).toBeUndefined()
})
