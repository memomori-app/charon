import { afterEach, expect, test } from 'vitest'
import '../../docs-layout.css'
import { DEFAULT_LABELS, themeLabels } from './labels.ts'
import {
  nextTheme,
  startTheme,
  THEME_SCRIPT,
  THEME_STORAGE_KEY,
} from './theme.ts'

afterEach(() => {
  localStorage.removeItem(THEME_STORAGE_KEY)
  delete document.documentElement.dataset.charonDocsTheme
})

test('the first click from the system theme changes how the page looks, the third goes back to the system', () => {
  expect(nextTheme('system', 'dark')).toBe('light')
  expect(nextTheme('light', 'dark')).toBe('dark')
  expect(nextTheme('dark', 'dark')).toBe('system')
  expect(nextTheme('system', 'light')).toBe('dark')
  expect(nextTheme('dark', 'light')).toBe('light')
  expect(nextTheme('light', 'light')).toBe('system')
})

test('the theme button saves the theme, sets the color scheme and names the theme', () => {
  document.body.innerHTML = `<button type="button" data-charon-docs-theme="${JSON.stringify(themeLabels(DEFAULT_LABELS)).replaceAll('"', '&quot;')}"></button>`
  const button = document.querySelector('button')!
  const root = document.documentElement
  const system = matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
  const opposite = system === 'dark' ? 'light' : 'dark'
  startTheme()
  expect(button.getAttribute('aria-label')).toBe('Theme: system')

  button.click()
  expect(root.dataset.charonDocsTheme).toBe(opposite)
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(opposite)
  expect(getComputedStyle(root).colorScheme).toBe(opposite)
  expect(button.getAttribute('aria-label')).toBe(`Theme: ${opposite}`)

  button.click()
  expect(getComputedStyle(root).colorScheme).toBe(system)

  button.click()
  expect(root.dataset.charonDocsTheme).toBeUndefined()
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
  expect(getComputedStyle(root).colorScheme).toBe('light dark')
})

test('the head script applies a saved theme before the page script runs', () => {
  localStorage.setItem(THEME_STORAGE_KEY, 'dark')
  new Function(THEME_SCRIPT.replace(/^<script>|<\/script>$/g, ''))()
  expect(document.documentElement.dataset.charonDocsTheme).toBe('dark')

  delete document.documentElement.dataset.charonDocsTheme
  localStorage.setItem(THEME_STORAGE_KEY, 'neon')
  new Function(THEME_SCRIPT.replace(/^<script>|<\/script>$/g, ''))()
  expect(document.documentElement.dataset.charonDocsTheme).toBeUndefined()
})
