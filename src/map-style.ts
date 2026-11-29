import type { StyleSpecification } from 'maplibre-gl'

const MAP_TILE_ORIGIN = 'https://tiles.openfreemap.org'

export type MapStyle = string | StyleSpecification

export function tileStyle(colorScheme: 'light' | 'dark'): string {
  return `${MAP_TILE_ORIGIN}/styles/${colorScheme === 'dark' ? 'dark' : 'positron'}`
}
