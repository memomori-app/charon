import { describe, expect, test } from 'vitest'
import { page } from 'vitest/browser'
import { renderToHtml } from './parser.ts'
import { extractToc } from './toc.ts'
import '../assets/css/styles.css'

async function draw(source: string, width = 800): Promise<HTMLElement> {
  await page.viewport(1200, 900)
  const el = document.createElement('article')
  el.className = 'charon'
  el.style.width = `${width}px`
  el.innerHTML = await renderToHtml(source)
  document.body.replaceChildren(el)
  return el
}

const lefts = (els: Iterable<Element>) => [
  ...new Set([...els].map((el) => Math.round(el.getBoundingClientRect().left))),
]

const grid = (options: string, ...columns: string[]) =>
  [
    `::: grid ${options}`,
    ...columns.map((text) => `::: col\n${text}\n:::`),
    ':::',
  ].join('\n')

describe('grid', () => {
  test('has as many columns as it has parts', async () => {
    const el = await draw(grid('', 'a', 'b', 'c'))
    expect(lefts(el.querySelectorAll('.layout-col'))).toHaveLength(3)
  })

  test('takes a count or widths, and a part can span', async () => {
    const wrapped = await draw(grid('{columns=2}', 'a', 'b', 'c'))
    expect(lefts(wrapped.querySelectorAll('.layout-col'))).toHaveLength(2)
    const uneven = await draw(grid('{columns=2:1 gap=none}', 'a', 'b'), 600)
    const [first, second] = uneven.querySelectorAll('.layout-col')
    expect(first!.getBoundingClientRect().width).toBeCloseTo(400, 0)
    expect(second!.getBoundingClientRect().width).toBeCloseTo(200, 0)
    const spanned = await draw(
      '::: grid {columns=2 gap=none}\n::: col {span=2}\na\n:::\n::: col\nb\n:::\n:::',
      600,
    )
    expect(
      spanned.querySelector('.layout-col')!.getBoundingClientRect().width,
    ).toBeCloseTo(600, 0)
  })

  test('follows the width of the note, not the screen', async () => {
    const source = grid('{columns=2:1:1}', 'a', 'b', 'c')
    expect(
      lefts((await draw(source, 500)).querySelectorAll('.layout-col')),
    ).toHaveLength(2)
    expect(
      lefts((await draw(source, 340)).querySelectorAll('.layout-col')),
    ).toHaveLength(1)
  })

  test('ignores an option it does not know, and one with a bad value', async () => {
    expect(
      await renderToHtml(grid('{gap=7px color=red columns=0:x}', 'a', 'b')),
    ).toBe(await renderToHtml(grid('', 'a', 'b')))
  })
})

describe('stack', () => {
  test('lays out its items down or across', async () => {
    const items = (options: string) =>
      `::: stack ${options}\n::: item\na\n:::\n::: item\nb\n\nc\n:::\n:::`
    const down = await draw(items(''))
    expect(lefts(down.querySelectorAll('p'))).toHaveLength(1)
    const across = await draw(items('{direction=horizontal}'))
    expect(lefts(across.querySelectorAll('p'))).toHaveLength(2)
  })

  test('an item that grows takes the space left', async () => {
    const el = await draw(
      '::: stack {direction=horizontal gap=none}\n::: item {grow}\na\n:::\n::: item\nb\n:::\n:::',
      600,
    )
    const [first] = el.querySelectorAll('.layout-item')
    expect(first!.getBoundingClientRect().width).toBeGreaterThan(500)
  })

  test('wrap=false scrolls inside the note', async () => {
    const words = 'a long line of words that takes some space'
    const el = await draw(
      `::: stack {direction=horizontal wrap=false}\n::: item\n${words}\n:::\n::: item\n${words}\n:::\n:::`,
      400,
    )
    const stack = el.querySelector('.layout-stack')!
    expect(stack.scrollWidth).toBeGreaterThan(stack.clientWidth)
    expect(el.scrollWidth).toBe(el.clientWidth)
  })
})

describe('steps', () => {
  const steps = (options: string) =>
    `::: steps ${options}\n::: step {title="Rinse" done}\nTwice.\n:::\n::: step {title="<b>Cook</b>"}\nSlowly.\n:::\n:::`

  test('show titles as text, and say which are done', async () => {
    const el = await draw(steps(''))
    const titles = [...el.querySelectorAll('.layout-title')]
    expect(titles.map((title) => title.textContent)).toEqual([
      'Rinse',
      '<b>Cook</b>',
    ])
    const done = page.elementLocator(el).getByRole('img', { name: 'Done' })
    expect(done.elements()).toHaveLength(1)
    expect(el.querySelectorAll('[role=list] > [role=listitem]')).toHaveLength(2)
  })

  test('mark each step with a circle, a number or a check', async () => {
    const markOf = async (options: string) => {
      const el = await draw(steps(options))
      const mark = el.querySelector(
        '.layout-step:not([data-done]) .layout-mark',
      )!
      return getComputedStyle(mark, '::before').content
    }
    expect(await markOf('')).toBe('""')
    expect(await renderToHtml(steps(''))).toBe(
      await renderToHtml(steps('{marker=circle}')),
    )
    expect(await markOf('{marker=number}')).toContain('counter')
    expect(await markOf('{marker=check}')).toBe('""')
  })

  test('go across when asked, and down again where that is too narrow', async () => {
    const source = steps('{direction=horizontal}')
    expect(
      lefts((await draw(source)).querySelectorAll('.layout-step')),
    ).toHaveLength(2)
    expect(
      lefts((await draw(source, 340)).querySelectorAll('.layout-step')),
    ).toHaveLength(1)
  })
})

describe('accordion', () => {
  const accordion = (options: string) =>
    `::: accordion ${options}\n::: panel {title="One" open}\na\n:::\n::: panel {title="Two" open}\nb\n:::\n::: panel\nc\n:::\n:::`

  test('has a part that opens per item', async () => {
    const el = await draw(accordion(''))
    const items = [...el.querySelectorAll('details')]
    expect(items.map((item) => item.open)).toEqual([true, true, false])
    expect(
      items.map((item) => item.querySelector('summary')!.textContent),
    ).toEqual(['One', 'Two', 'Untitled'])
  })

  test('single keeps one open at a time', async () => {
    const el = await draw(accordion('{single}'))
    const items = [...el.querySelectorAll('details')]
    expect(items.map((item) => item.open)).toEqual([true, false, false])
    items[1]!.querySelector('summary')!.click()
    await expect
      .poll(() => items.map((item) => item.open))
      .toEqual([false, true, false])
  })
})

const bare = (html: string) =>
  html.replace(/ data-(?:container|option)="[^"]*"/g, '')

describe('spoilers and alerts', () => {
  test('an alert is the callout of its type, and info without one', async () => {
    for (const type of ['info', 'success', 'warning', 'danger'])
      expect(
        bare(await renderToHtml(`::: alert {type=${type}}\nWait.\n:::`)),
      ).toBe(await renderToHtml(`> [!${type}]\n>\n> Wait.`))
    const info = await renderToHtml('::: alert\nWait.\n:::')
    expect(info).toContain('callout-info')
    expect(await renderToHtml('::: alert {type=loud}\nWait.\n:::')).toBe(info)
  })

  test('a spoiler is shut until it is opened, with its title after its name or in its options', async () => {
    const el = await draw(
      [
        ':::spoiler Click to show <b>\nshut\n:::',
        ':::spoiler {state="open"} Expanded\nopen\n:::',
        '::: spoiler {title="A {b}" open}\nopen\n:::',
        ':::spoiler\nshut\n:::',
      ].join('\n\n'),
    )
    const spoilers = [...el.querySelectorAll('details')]
    expect(
      spoilers.map((it) => it.querySelector('summary')!.textContent),
    ).toEqual(['Click to show <b>', 'Expanded', 'A {b}', 'Spoiler'])
    expect(spoilers.map(({ open }) => open)).toEqual([false, true, true, false])
  })

  test('blocks nest with a longer outer fence', async () => {
    const el = await draw(
      '::::alert\nout\n:::alert {type=warning}\nin\n:::\nout\n::::\n\nafter',
    )
    expect(
      el.querySelector('.callout-info > .callout-warning')!.textContent,
    ).toContain('in')
    expect(el.lastElementChild!.textContent).toBe('after')
  })

  test('a heading in an alert starts no section, as in a callout', () => {
    expect(extractToc('::: alert\n## A\n:::')).toEqual([])
    expect(extractToc(':::spoiler\n## A\n:::')).toHaveLength(1)
  })
})
