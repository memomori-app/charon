import type {
  Feature,
  FeatureCollection,
  GeoJsonObject,
  Geometry,
  Position,
} from 'geojson'

export type Bounds = [[number, number], [number, number]]

export type MapFact = [label: string, value: string]

export type ParsedGeoJSON =
  | {
      ok: true
      collection: FeatureCollection
      bounds: Bounds | null
      facts: MapFact[]
    }
  | { ok: false; error: string }

const GEOMETRY_TYPES = new Set([
  'Point',
  'MultiPoint',
  'LineString',
  'MultiLineString',
  'Polygon',
  'MultiPolygon',
  'GeometryCollection',
])

export function parseGeoJSON(text: string): ParsedGeoJSON {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This is not valid JSON.' }
  }

  const collection = toCollection(value)
  if (!collection)
    return {
      ok: false,
      error:
        'This JSON is not GeoJSON: it needs a "type" such as FeatureCollection, Feature or Point.',
    }

  return { ok: true, collection, bounds: boundsOf(collection), facts: [] }
}

function toCollection(value: unknown): FeatureCollection | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null
  const object = value as unknown as GeoJsonObject

  if (object.type === 'FeatureCollection') {
    const features = (value as { features?: unknown }).features
    if (!Array.isArray(features)) return null
    return {
      type: 'FeatureCollection',
      features: features.filter(isFeature),
    }
  }
  if (isFeature(value)) return { type: 'FeatureCollection', features: [value] }
  if (GEOMETRY_TYPES.has(object.type))
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: value as unknown as Geometry,
          properties: {},
        },
      ],
    }
  return null
}

function isFeature(value: unknown): value is Feature {
  return isRecord(value) && value.type === 'Feature' && 'geometry' in value
}

/**
 * The smallest box around every shape. A box that crosses the 180° line has an
 * east above 180.
 */
export function boundsOf(collection: FeatureCollection): Bounds | null {
  let south = Infinity
  let north = -Infinity
  const spans: Span[] = []

  const visit = (coordinates: unknown, line: Span | null) => {
    if (!Array.isArray(coordinates)) return
    if (isPosition(coordinates)) {
      const [lng, lat] = coordinates
      south = Math.min(south, lat)
      north = Math.max(north, lat)
      if (line) {
        line[0] = Math.min(line[0], lng)
        line[1] = Math.max(line[1], lng)
      } else spans.push([lng, lng])
      return
    }
    const part: Span | null = line && [Infinity, -Infinity]
    for (const child of coordinates) visit(child, part)
    if (part && part[0] <= part[1]) spans.push(part)
  }

  const visitGeometry = (geometry: Geometry | null | undefined) => {
    if (!geometry) return
    if (geometry.type === 'GeometryCollection') {
      if (Array.isArray(geometry.geometries))
        geometry.geometries.forEach(visitGeometry)
      return
    }
    const separate = geometry.type === 'Point' || geometry.type === 'MultiPoint'
    visit(geometry.coordinates, separate ? null : [0, 0])
  }

  for (const feature of collection.features) visitGeometry(feature.geometry)

  if (spans.length === 0) return null
  const [west, east] = smallestSpan(spans)
  return [
    [west, south],
    [east, north],
  ]
}

type Span = [west: number, east: number]

function smallestSpan(spans: Span[]): Span {
  spans.sort(([a], [b]) => a - b)
  const west = spans[0][0]
  let east = spans[0][1]
  let widest = 0
  let gap: Span = [0, 0]
  for (const [start, end] of spans) {
    if (start - east > widest) {
      widest = start - east
      gap = [east, start]
    }
    east = Math.max(east, end)
  }
  return west + 360 - east >= widest ? [west, east] : [gap[1], gap[0] + 360]
}

export function isPosition(value: unknown[]): value is Position {
  return (
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    Math.abs(value[0]) <= 180 &&
    Math.abs(value[1]) <= 90
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
