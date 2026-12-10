import { expect, test } from 'vitest'
import { createRenderer, renderToHtml } from './parser.ts'

const tex = (latex: string) =>
  `<annotation encoding="application/x-tex">${latex}</annotation>`

test('backslash parentheses render inline math inside the paragraph', async () => {
  const html = await renderToHtml('The area is \\(A = \\pi r^2\\) here.')
  expect(html).toMatch(/^<p>The area is <span class="katex">/)
  expect(html).toContain(tex('A = \\pi r^2'))
  expect(html).not.toContain('katex-display')
})

test('backslash brackets on their own lines render display math and keep trailing braces', async () => {
  const html = await renderToHtml(
    'Series:\n\\[\nS_n = \\frac{n(a_1 + a_n)}{2}\n\\]\nAfter.',
  )
  expect(html).toContain('<p>Series:</p>')
  expect(html).toContain('<p class="katex-block">')
  expect(html).toContain(tex('\nS_n = \\frac{n(a_1 + a_n)}{2}\n'))
  expect(html).toContain('<p>After.</p>')
  expect(html).not.toContain('2=""')
})

test('backslash brackets on one line render display math', async () => {
  const html = await renderToHtml('\\[ x^2 \\]')
  expect(html).toContain('<p class="katex-block">')
  expect(html).toContain(tex(' x^2 '))
})

test('escaped brackets inside prose stay brackets, as pandoc writes them', async () => {
  expect(await renderToHtml('See \\[1\\] and \\[2\\].')).toBe(
    '<p>See [1] and [2].</p>',
  )
})

test('a bracket line with text after its close is not display math', async () => {
  expect(await renderToHtml('\\[1\\] is the first source.')).toBe(
    '<p>[1] is the first source.</p>',
  )
})

test('an escaped backslash, an unclosed parenthesis and a code span stay text', async () => {
  expect(await renderToHtml('A \\\\(b\\\\) c')).toBe('<p>A \\(b\\) c</p>')
  expect(await renderToHtml('Open \\( only')).toBe('<p>Open ( only</p>')
  expect(await renderToHtml('Code `\\(x\\)` here')).toBe(
    '<p>Code <code>\\(x\\)</code> here</p>',
  )
})

test('latex line breaks inside parentheses do not close the math early', async () => {
  const html = await renderToHtml(
    '\\(\\begin{matrix} a \\\\ b \\end{matrix}\\)',
  )
  expect(html).toContain(tex('\\begin{matrix} a \\\\ b \\end{matrix}'))
})

test('a math fence renders display math with its source lines', async () => {
  const html = await renderToHtml('```math\ne^{i\\pi} + 1 = 0\n```', {
    sourceLines: true,
  })
  expect(html).toContain(
    '<div data-source-line-start="0" data-source-line-end="2">\n<p class="katex-block">',
  )
  expect(html).toContain(tex('e^{i\\pi} + 1 = 0\n'))
  expect(html).not.toContain('<pre')
})

test('a math fence the caller turns off or renders itself skips KaTeX', async () => {
  const source = '```math\nx^2\n```'
  const off = await createRenderer({ fences: { math: null } }).render(source)
  expect(off).toContain('<pre class="tm-code" data-lang="math">')
  const own = await createRenderer({
    fences: { math: (block) => `<x-math>${block.value}</x-math>` },
  }).render(source)
  expect(own).toBe('<x-math>x^2\n</x-math>')
})

test('math: false disables inline, block and fence math syntax', async () => {
  const renderer = createRenderer({ math: false })
  expect(await renderer.render('$x^2$ and \\(y\\)')).toBe(
    '<p>$x^2$ and (y)</p>',
  )
  expect(await renderer.render('```math\nx^2\n```')).toContain(
    '<pre class="tm-code" data-lang="math">',
  )
})
