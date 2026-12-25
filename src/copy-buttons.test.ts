import { afterEach, expect, test, vi } from 'vitest'
import { copyButtons } from './copy-buttons.ts'
import { renderToHtml } from './parser.ts'

const copied: string[] = []
vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(async (text) => {
  copied.push(text)
})

afterEach(() => {
  copied.length = 0
  document.body.replaceChildren()
})

async function page(source: string): Promise<HTMLElement> {
  const article = document.createElement('article')
  article.innerHTML = await renderToHtml(source)
  document.body.append(article)
  return article
}

const click = (element: Element) =>
  element.dispatchEvent(new MouseEvent('click', { bubbles: true }))

test('a copy button copies its block, and shows the check until the time runs out', async () => {
  const article = await page('```ts\nconst fare = 3\n```')
  const stop = copyButtons(article, { duration: 20 })
  const button = article.querySelector<HTMLElement>('.copy-button')!

  click(button.querySelector('svg')!)
  await vi.waitFor(() => expect(copied).toEqual(['const fare = 3']))
  expect(button.dataset.copied).toBe('')
  expect(button.getAttribute('aria-label')).toBe('Copied')

  await vi.waitFor(() => expect(button.dataset.copied).toBeUndefined())
  expect(button.getAttribute('aria-label')).toBe('Copy code')
  stop()
})

test('one call serves blocks rendered later, until it stops', async () => {
  const article = await page('Text')
  const stop = copyButtons(article)
  article.innerHTML = await renderToHtml('```\nlater\n```')

  click(article.querySelector('.copy-button')!)
  await vi.waitFor(() => expect(copied).toEqual(['later']))

  stop()
  click(article.querySelector('.copy-button')!)
  await new Promise((done) => setTimeout(done, 10))
  expect(copied).toEqual(['later'])
})

test('a button outside the root is left to its own page', async () => {
  const inside = await page('Text')
  const outside = await page('```\nelsewhere\n```')
  const stop = copyButtons(inside)

  click(outside.querySelector('.copy-button')!)
  await new Promise((done) => setTimeout(done, 10))
  expect(copied).toEqual([])
  stop()
})

test('a refused copy shows no check and calls onError', async () => {
  const article = await page('```\nsecret\n```')
  const refused = new DOMException('Denied', 'NotAllowedError')
  const errors: unknown[] = []
  vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(refused)
  const stop = copyButtons(article, { onError: (error) => errors.push(error) })
  const button = article.querySelector<HTMLElement>('.copy-button')!

  click(button)
  await vi.waitFor(() => expect(errors).toEqual([refused]))
  expect(button.dataset.copied).toBeUndefined()
  stop()
})

test('a second call on the same container leaves the label right', async () => {
  const article = await page('```\ntwice\n```')
  const stops = [
    copyButtons(article, { duration: 20 }),
    copyButtons(article, { duration: 40 }),
  ]
  const button = article.querySelector<HTMLElement>('.copy-button')!

  click(button)
  await vi.waitFor(() => expect(button.dataset.copied).toBe(''), {
    interval: 1,
  })
  await vi.waitFor(() => expect(button.dataset.copied).toBeUndefined(), {
    interval: 1,
  })
  await new Promise((done) => setTimeout(done, 30))
  expect(button.getAttribute('aria-label')).toBe('Copy code')
  for (const stop of stops) stop()
})

test('a button with data-copy copies that text', async () => {
  const article = await page('Install it')
  article.insertAdjacentHTML(
    'beforeend',
    '<button data-copy="npm install x" aria-label="Copy">Copy</button>',
  )
  const stop = copyButtons(article)
  click(article.querySelector('button')!)
  await vi.waitFor(() => expect(copied).toEqual(['npm install x']))
  stop()
})

test.each(['allow', 'deny'])(
  'a copy that ends after stop changes nothing: %s',
  async (answer) => {
    let settle!: { resolve: () => void; reject: (error: Error) => void }
    const pending = new Promise<void>(
      (resolve, reject) => (settle = { resolve, reject }),
    )
    const spy = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockReturnValue(pending)
    const root = document.createElement('div')
    root.innerHTML = '<button data-copy="x" aria-label="Copy"></button>'
    const button = root.querySelector('button')!
    const onError = vi.fn()
    const stop = copyButtons(root, { onError })
    button.click()
    stop()
    if (answer === 'allow') settle.resolve()
    else settle.reject(new Error('no'))
    await new Promise((done) => setTimeout(done, 5))
    spy.mockRestore()
    expect(button.getAttribute('aria-label')).toBe('Copy')
    expect(onError).not.toHaveBeenCalled()
  },
)
