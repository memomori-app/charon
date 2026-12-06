import { expect, test } from 'vitest'
import { contentsHtml } from './contents.ts'

test('a heading id cannot break out of its link', () => {
  const heading = (id: string) => ({ level: 2, id, text: id, html: id })
  const html = contentsHtml([heading('a"b'), heading('c'), heading('d')])
  const nav = new DOMParser().parseFromString(html, 'text/html')
  expect(nav.querySelector('a')!.getAttribute('href')).toBe('#a"b')
})
