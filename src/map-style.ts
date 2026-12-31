import type { StyleSpecification } from 'maplibre-gl'

const MAP_TILE_ORIGIN = 'https://tiles.openfreemap.org'

export type MapStyle = string | StyleSpecification

/** A plain light background, for a map whose tiles cannot load. */
export const PLAIN_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#f5f5f5' },
    },
  ],
}

export function tileStyle(colorScheme: 'light' | 'dark'): string {
  return `${MAP_TILE_ORIGIN}/styles/${colorScheme === 'dark' ? 'dark' : 'positron'}`
}

export type ColorScheme = 'light' | 'dark'

/**
 * Whether the page shows light or dark: the `color-scheme` on its root, which
 * a theme button sets, or the system's when the root allows both.
 */
export function pageColorScheme(
  root: HTMLElement = document.documentElement,
): ColorScheme {
  const schemes = getComputedStyle(root)
    .colorScheme.split(/\s+/)
    .filter((scheme): scheme is ColorScheme =>
      ['light', 'dark'].includes(scheme),
    )
  if (schemes.length === 1) return schemes[0]
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/**
 * Calls `onChange` whenever the page turns light or dark, from a theme button
 * or the system. Returns a function that stops watching.
 */
export function watchColorScheme(
  onChange: (scheme: ColorScheme) => void,
  root: HTMLElement = document.documentElement,
): () => void {
  let scheme = pageColorScheme(root)
  const check = () => {
    const next = pageColorScheme(root)
    if (next === scheme) return
    scheme = next
    onChange(next)
  }
  const observer = new MutationObserver(check)
  observer.observe(root, { attributes: true })
  const system = matchMedia('(prefers-color-scheme: dark)')
  system.addEventListener('change', check)
  return () => {
    observer.disconnect()
    system.removeEventListener('change', check)
  }
}
