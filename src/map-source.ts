import { parseGeoJSON, type ParsedGeoJSON } from './geojson.ts'
import { parseGpx } from './gpx.ts'

export function parseMap(text: string): ParsedGeoJSON {
  const source = text.trimStart()
  if (!source) return { ok: false, error: 'This map is empty.' }
  return source.startsWith('<') ? parseGpx(source) : parseGeoJSON(source)
}
