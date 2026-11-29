import type { ThemeLabels } from './labels.ts'

export const THEME_STORAGE_KEY = 'charon-docs-theme'

/**
 * Applies the reader's saved theme before the page paints, so it never
 * flashes the system theme first. The module script runs too late for that.
 */
export const THEME_SCRIPT = `<script>try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.charonDocsTheme=t}catch(e){}</script>`

export type Theme = 'system' | 'light' | 'dark'

function savedTheme(): Theme {
  try {
    const theme = localStorage.getItem(THEME_STORAGE_KEY)
    return theme === 'light' || theme === 'dark' ? theme : 'system'
  } catch {
    return 'system'
  }
}

function systemTheme(): 'light' | 'dark' {
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/**
 * The theme a click moves to. The first click from the system theme always
 * changes how the page looks, then the other theme, then back to the system.
 */
export function nextTheme(theme: Theme, system: 'light' | 'dark'): Theme {
  const opposite = system === 'dark' ? 'light' : 'dark'
  if (theme === 'system') return opposite
  if (theme === opposite) return system
  return 'system'
}

export function startTheme() {
  const buttons = [
    ...document.querySelectorAll<HTMLButtonElement>(
      'button[data-charon-docs-theme]',
    ),
  ]
  const show = (theme: Theme) => {
    const root = document.documentElement
    if (theme === 'system') delete root.dataset.charonDocsTheme
    else root.dataset.charonDocsTheme = theme
    for (const button of buttons) {
      const labels = JSON.parse(
        button.dataset.charonDocsTheme || '{}',
      ) as Partial<ThemeLabels>
      const label = {
        system: labels.themeSystem,
        light: labels.themeLight,
        dark: labels.themeDark,
      }[theme]
      if (!label) continue
      button.setAttribute('aria-label', label)
      button.title = label
    }
  }
  show(savedTheme())
  for (const button of buttons)
    button.addEventListener('click', () => {
      const theme = nextTheme(savedTheme(), systemTheme())
      try {
        if (theme === 'system') localStorage.removeItem(THEME_STORAGE_KEY)
        else localStorage.setItem(THEME_STORAGE_KEY, theme)
      } catch {}
      show(theme)
    })
  window.addEventListener('storage', (event) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null)
      show(savedTheme())
  })
}
