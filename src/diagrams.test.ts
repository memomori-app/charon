import { expect, test } from 'vitest'
import { diagramDrawer } from './diagrams.ts'
import { renderToHtml } from './parser.ts'

test('one drawer numbers its diagrams across calls, so a page never repeats an id', async () => {
  const draw = diagramDrawer({ idPrefix: 'page-' })
  const fence = '```mermaid\ngraph TD\n  accTitle: Flow\n  A --> B\n```'
  const first = await draw(await renderToHtml(fence))
  const second = await draw(await renderToHtml(fence))
  expect(first).toContain('<svg')
  expect(first).not.toContain('data-content')
  expect(first).toContain('id="page-0-title"')
  expect(second).toContain('id="page-1-title"')
  expect(second).not.toContain('page-0')
})

async function drawDark(source: string) {
  await import('../assets/css/charon.css')
  const host = document.createElement('article')
  host.className = 'charon'
  host.style.colorScheme = 'dark'
  host.innerHTML = await diagramDrawer()(await renderToHtml(source))
  document.body.append(host)
  return host
}

test('a diagram draws readable arrows under a dark color scheme', async () => {
  const host = await drawDark('```mermaid\ngraph LR\n  A --> B\n```')
  const edge = host.querySelector<SVGPathElement>('.pele-edge path')!
  const marker = host.querySelector<SVGPathElement>('.pele-marker')!
  expect(getComputedStyle(edge).stroke).toBe('rgb(212, 212, 212)')
  expect(getComputedStyle(marker).fill).toBe('rgb(212, 212, 212)')
  host.remove()
})

test('a page restyles diagrams with a plain .mermaid rule, even one loaded before Charon', async () => {
  const style = document.createElement('style')
  style.textContent = '.mermaid { --pele-line: rgb(1, 2, 3) }'
  document.head.prepend(style)
  const host = await drawDark('```mermaid\ngraph LR\n  A --> B\n```')
  expect(getComputedStyle(host.querySelector('.pele-edge path')!).stroke).toBe(
    'rgb(1, 2, 3)',
  )
  host.remove()
  style.remove()
})
