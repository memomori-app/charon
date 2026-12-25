import { expect, test } from 'vitest'
import { renderToHtml } from './parser.ts'

test('a callout takes its tone from its kind, and its title from the line or the kind', async () => {
  expect(await renderToHtml('> [!tip]\n> Use it.')).toBe(
    '<blockquote class="callout callout-tip" data-callout="tip">\n<p class="callout-title">Tip</p>\n<p>Use it.</p>\n</blockquote>',
  )
  const titled = await renderToHtml('> [!warning] Mind **this**\n> Body')
  expect(titled).toContain('class="callout callout-warning"')
  expect(titled).toContain(
    '<p class="callout-title">Mind <strong>this</strong></p>',
  )
  const unknown = await renderToHtml('> [!made-up]\n> x')
  expect(unknown).toContain(
    'class="callout callout-info" data-callout="made-up"',
  )
  expect(unknown).toContain('<p class="callout-title">Made up</p>')
})

test('a callout with - folds and one with + opens, as a details element', async () => {
  expect(await renderToHtml('> [!faq]- Folded\n> Hidden')).toBe(
    '<details class="callout callout-warning" data-callout="faq">\n<summary class="callout-title">Folded</summary>\n<p>Hidden</p>\n</details>',
  )
  expect(await renderToHtml('> [!faq]+ Open\n> Shown')).toContain(
    'data-callout="faq" open="">',
  )
})

test('callouts nest, and a quote without a marker stays a quote', async () => {
  const nested = await renderToHtml('> [!note]\n> > [!bug] Inner\n> > y')
  expect(nested).toContain('data-callout="note"')
  expect(nested).toContain(
    '<blockquote class="callout callout-danger" data-callout="bug">',
  )
  expect(await renderToHtml('> Plain quote')).toBe(
    '<blockquote>\n<p>Plain quote</p>\n</blockquote>',
  )
})

test('emphasis over the title line break closes in the title and reopens in the body', async () => {
  const html = await renderToHtml('> [!note] **a\n> b** c')
  expect(html).toContain('<strong>a</strong></p>')
  expect(html).toContain('<strong>b</strong> c')
})

test('a kind named like an Object member is a plain callout', async () => {
  expect(await renderToHtml('> [!constructor] a')).toContain(
    'class="callout callout-info"',
  )
})
