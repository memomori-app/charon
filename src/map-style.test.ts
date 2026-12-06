import { afterEach, expect, test } from 'vitest'
import { pageColorScheme, tileStyle, watchColorScheme } from './map-style.ts'

const root = document.documentElement
// A page that follows the system unless a theme button sets one scheme.
document.head.append(
  Object.assign(document.createElement('style'), {
    textContent: ':root { color-scheme: light dark; }',
  }),
)
const system = () =>
  matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'

afterEach(() => {
  root.style.colorScheme = ''
})

test('the page is light or dark by its color scheme, or the system when it allows both', () => {
  expect(pageColorScheme()).toBe(system())
  root.style.colorScheme = 'dark'
  expect(pageColorScheme()).toBe('dark')
  root.style.colorScheme = 'light'
  expect(pageColorScheme()).toBe('light')
  root.style.colorScheme = 'only dark'
  expect(pageColorScheme()).toBe('dark')
})

test('maps restyle when a theme button turns the page, and not when nothing shows a change', async () => {
  const opposite = system() === 'dark' ? 'light' : 'dark'
  const styles: string[] = []
  const stop = watchColorScheme((scheme) => styles.push(tileStyle(scheme)))

  root.style.colorScheme = system()
  await Promise.resolve()
  expect(styles).toEqual([])

  root.style.colorScheme = opposite
  await Promise.resolve()
  expect(styles).toEqual([tileStyle(opposite)])

  root.style.colorScheme = ''
  await Promise.resolve()
  expect(styles).toEqual([tileStyle(opposite), tileStyle(system())])

  stop()
  root.style.colorScheme = opposite
  await Promise.resolve()
  expect(styles).toHaveLength(2)
})
