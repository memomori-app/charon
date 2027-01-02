import { afterEach, expect, test } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import {
  LAYOUT_CHANGE,
  layoutControls,
  revealInLayouts,
  type LayoutChange,
  type LayoutControls,
} from './layout-controls.ts'
import { renderToHtml } from './parser.ts'
import '../assets/css/styles.css'

const TABS =
  '::: tabs\n::: tab {title="Mac"}\nbrew\n:::\n::: tab {title="Linux"}\napt\n\n## Deep\n:::\n:::'
const SLIDES = `::: slider\n${['a', 'b', 'c'].map((text) => `::: slide\n${text}\n:::`).join('\n')}\n:::`

let controls: LayoutControls | undefined
afterEach(() => controls?.stop())

async function draw(source: string): Promise<HTMLElement> {
  await page.viewport(900, 700)
  const el = document.createElement('article')
  el.className = 'charon'
  el.style.width = '600px'
  el.innerHTML = await renderToHtml(source)
  document.body.replaceChildren(el)
  controls = layoutControls(el)
  return el
}

const tab = (name: string) => page.getByRole('tab', { name })

test('tabs show one part, by click and by arrow key', async () => {
  await draw(TABS)
  await expect.element(page.getByText('brew')).toBeVisible()
  await expect.element(page.getByText('apt')).not.toBeVisible()
  await tab('Linux').click()
  await expect.element(page.getByText('apt')).toBeVisible()
  await expect.element(tab('Linux')).toHaveAttribute('aria-selected', 'true')
  await userEvent.keyboard('{ArrowRight}')
  await expect.element(tab('Mac')).toHaveFocus()
  await expect.element(page.getByText('brew')).toBeVisible()
})

test('tabs without the script show every part under its title', async () => {
  const el = await draw('')
  el.innerHTML = await renderToHtml(TABS)
  await expect.element(page.getByText('Linux')).toBeVisible()
  await expect.element(page.getByText('apt')).toBeVisible()
})

test('`open` picks the first tab shown', async () => {
  await draw(TABS.replace('"Linux"', '"Linux" open'))
  await expect.element(page.getByText('apt')).toBeVisible()
})

test('a new render keeps what the reader opened, until reset', async () => {
  const el = await draw(
    `${TABS}\n\n::: accordion\n::: panel {title="Bus?"}\nYes\n:::\n:::`,
  )
  const html = await renderToHtml(
    `${TABS}\n\n::: accordion\n::: panel {title="Bus?"}\nYes!\n:::\n:::`,
  )
  await tab('Linux').click()
  await page.getByText('Bus?').click()
  await expect.element(page.getByText('Yes')).toBeVisible()
  await new Promise(requestAnimationFrame)
  el.innerHTML = html
  controls!.take()
  await expect.element(page.getByText('apt')).toBeVisible()
  await expect.element(page.getByText('Yes!')).toBeVisible()
  controls!.reset()
  el.innerHTML = html
  controls!.take()
  await expect.element(page.getByText('brew')).toBeVisible()
})

test('a slider moves by its buttons, and stops at its ends', async () => {
  const el = await draw(SLIDES)
  const cells = el.querySelector('.layout-cells')!
  const changes: string[] = []
  el.addEventListener(LAYOUT_CHANGE, (event) => {
    changes.push((event as LayoutChange).detail.part.textContent!.trim()[0]!)
  })
  const next = page.getByRole('button', { name: 'Next slide' })
  await expect
    .element(page.getByRole('button', { name: 'Previous slide' }))
    .toBeDisabled()
  await next.click()
  await expect.poll(() => changes).toEqual(['b'])
  await page.getByRole('button', { name: 'Slide 3' }).click()
  await expect.element(next).toBeDisabled()
  await expect
    .poll(() => cells.scrollLeft)
    .toBeCloseTo(cells.scrollWidth - cells.clientWidth, 0)
})

test('a slider can show a part of the next slide, and steps back from its end', async () => {
  const slides = ['a', 'b', 'c', 'd'].map((text) => `::: slide\n${text}\n:::`)
  const el = await draw(
    `::: slider {show=2.5 gap=none}\n${slides.join('\n')}\n:::`,
  )
  const cells = el.querySelector('.layout-cells')!
  expect(
    el.querySelector('.layout-slide')!.getBoundingClientRect().width,
  ).toBeCloseTo(240, 0)
  const next = page.getByRole('button', { name: 'Next slide' })
  const previous = page.getByRole('button', { name: 'Previous slide' })
  const at = () => Math.round(cells.scrollLeft)
  await next.click()
  await expect.poll(at).toBe(240)
  await next.click()
  await expect.poll(at).toBe(360)
  await expect.element(next).toBeDisabled()
  await previous.click()
  await expect.poll(at).toBe(240)
  await previous.click()
  await expect.poll(at).toBe(0)
})

test('a slider has one dot for each place it can stop', async () => {
  const el = await draw(SLIDES.replace('slider', 'slider {show="2"}'))
  const dots = () =>
    [...el.querySelectorAll<HTMLElement>('[data-slide]')].filter(
      (dot) => getComputedStyle(dot).display !== 'none',
    )
  const current = () =>
    dots().map((dot) => dot.getAttribute('aria-current') === 'true')
  expect(current()).toEqual([true, false])
  await page.getByRole('button', { name: 'Slide 2' }).click()
  await expect.poll(current).toEqual([false, true])
  await expect
    .element(page.getByRole('button', { name: 'Next slide' }))
    .toBeDisabled()
  el.style.width = '300px'
  await expect.poll(() => dots().length).toBe(3)
})

test('quick clicks on a slider button each move one slide', async () => {
  const slides = ['a', 'b', 'c', 'd'].map((text) => `::: slide\n${text}\n:::`)
  const el = await draw(`::: slider {gap=none}\n${slides.join('\n')}\n:::`)
  const cells = el.querySelector<HTMLElement>('.layout-cells')!
  cells.style.scrollBehavior = 'smooth'
  const press = (step: string, times: number) => {
    const button = el.querySelector<HTMLElement>(`[data-step="${step}"]`)!
    for (let i = 0; i < times; i++) button.click()
  }
  const slide = () => cells.scrollLeft / cells.clientWidth
  press('1', 2)
  await expect.poll(slide).toBeCloseTo(2, 1)
  press('1', 3)
  await expect.poll(slide).toBeCloseTo(3, 1)
  press('-1', 2)
  await expect.poll(slide).toBeCloseTo(1, 1)
})

test('a slider that shows all its slides has no buttons', async () => {
  const el = await draw(SLIDES.replace('slider', 'slider {show=3}'))
  await expect
    .poll(
      () => el.querySelector<HTMLElement>('.layout-slider-controls')!.hidden,
    )
    .toBe(true)
})

test('a heading in a hidden part can be revealed', async () => {
  const el = await draw(TABS)
  revealInLayouts(el.querySelector('#deep')!)
  await expect.element(page.getByText('Deep')).toBeVisible()
  await expect.element(tab('Linux')).toHaveAttribute('aria-selected', 'true')
})

test('a tab opened for an anchor is still open after a new render', async () => {
  const el = await draw(TABS)
  revealInLayouts(el.querySelector('#deep')!)
  el.innerHTML = await renderToHtml(`${TABS}\n\ntyped`)
  controls!.take()
  await expect.element(tab('Linux')).toHaveAttribute('aria-selected', 'true')
})
