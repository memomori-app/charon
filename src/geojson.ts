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

export function boundsOf(collection: FeatureCollection): Bounds | null {
  let west = Infinity
  let south = Infinity
  let east = -Infinity
  let north = -Infinity

  const visit = (coordinates: unknown) => {
    if (!Array.isArray(coordinates)) return
    if (isPosition(coordinates)) {
      const [lng, lat] = coordinates
      west = Math.min(west, lng)
      east = Math.max(east, lng)
      south = Math.min(south, lat)
      north = Math.max(north, lat)
      return
    }
    for (const child of coordinates) visit(child)
  }

  const visitGeometry = (geometry: Geometry | null | undefined) => {
    if (!geometry) return
    if (geometry.type === 'GeometryCollection') {
      if (Array.isArray(geometry.geometries))
        geometry.geometries.forEach(visitGeometry)
      return
    }
    visit(geometry.coordinates)
  }

  for (const feature of collection.features) visitGeometry(feature.geometry)

  if (west > east) return null
  return [
    [west, south],
    [east, north],
  ]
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
