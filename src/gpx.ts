import type { Feature, Position } from 'geojson'
import {
  boundsOf,
  isPosition,
  type MapFact,
  type ParsedGeoJSON,
} from './geojson.ts'

type TrackPoint = {
  position: Position
  elevation: number | null
  time: number | null
}

type Totals = {
  distance: number
  time: number | null
  climb: number | null
}

const EARTH_RADIUS = 6_371_008.8
const CLIMB_STEP = 5

export function parseGpx(text: string): ParsedGeoJSON {
  const document = new DOMParser().parseFromString(text, 'application/xml')
  if (document.getElementsByTagName('parsererror').length > 0)
    return { ok: false, error: 'This is not valid XML.' }
  const root = document.documentElement
  if (root.localName !== 'gpx')
    return {
      ok: false,
      error: 'This XML is not GPX: it needs to start with a <gpx> element.',
    }

  const tracks = childrenOf(root, 'trk').flatMap(
    (track) =>
      pathOf(
        track,
        childrenOf(track, 'trkseg').map((part) => pointsOf(part, 'trkpt')),
      ) ?? [],
  )
  const routes = childrenOf(root, 'rte').flatMap(
    (route) =>
      pathOf(route, [pointsOf(route, 'rtept')], {
        'stroke-style': 'dashed',
      }) ?? [],
  )
  const waypoints = childrenOf(root, 'wpt').flatMap(
    (waypoint) => waypointOf(waypoint) ?? [],
  )

  const collection = {
    type: 'FeatureCollection' as const,
    features: [
      ...[...tracks, ...routes].map(({ feature }) => feature),
      ...waypoints,
    ],
  }
  const measured = tracks.length > 0 ? tracks : routes
  return {
    ok: true,
    collection,
    bounds: boundsOf(collection),
    facts:
      measured.length > 0
        ? factsOf(sum(measured.map(({ totals }) => totals)))
        : [],
  }
}

function pathOf(
  element: Element,
  parts: TrackPoint[][],
  style: Record<string, string> = {},
): { feature: Feature; totals: Totals } | null {
  const lines = parts.filter((points) => points.length > 1)
  if (lines.length === 0) return null
  const totals = measure(lines)
  return {
    totals,
    feature: {
      type: 'Feature',
      geometry: {
        type: 'MultiLineString',
        coordinates: lines.flatMap((points) =>
          splitAtDateLine(points.map(({ position }) => position)),
        ),
      },
      properties: {
        ...Object.fromEntries([...descriptionOf(element), ...factsOf(totals)]),
        ...style,
      },
    },
  }
}

function splitAtDateLine(line: Position[]): Position[][] {
  const parts: Position[][] = [[line[0]]]
  for (let index = 1; index < line.length; index++) {
    const [fromLng, fromLat] = line[index - 1]
    const [toLng, toLat] = line[index]
    if (Math.abs(toLng - fromLng) > 180) {
      const edge = fromLng > 0 ? 180 : -180
      const before = Math.abs(edge - fromLng)
      const after = Math.abs(edge + toLng)
      const share = before + after > 0 ? before / (before + after) : 0
      const lat = fromLat + (toLat - fromLat) * share
      parts.at(-1)!.push([edge, lat])
      parts.push([[-edge, lat]])
    }
    parts.at(-1)!.push(line[index])
  }
  return parts
}

function waypointOf(element: Element): Feature | null {
  const point = pointOf(element)
  if (!point) return null
  const facts = descriptionOf(element)
  if (point.elevation !== null)
    facts.push(['Elevation', formatHeight(point.elevation)])
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: point.position },
    properties: Object.fromEntries(facts),
  }
}

function childrenOf(element: Element, name: string): Element[] {
  return Array.from(element.children).filter(
    (child) => child.localName === name,
  )
}

function textOf(element: Element, name: string): string {
  let child = element.firstElementChild
  while (child && child.localName !== name) child = child.nextElementSibling
  return child?.textContent.trim() ?? ''
}

function descriptionOf(element: Element): MapFact[] {
  const facts: MapFact[] = [
    ['Name', textOf(element, 'name')],
    ['Description', textOf(element, 'desc')],
  ]
  return facts.filter(([, value]) => value !== '')
}

function pointsOf(element: Element, name: string): TrackPoint[] {
  return childrenOf(element, name).flatMap((child) => pointOf(child) ?? [])
}

function pointOf(element: Element): TrackPoint | null {
  const position = [
    numberIn(element.getAttribute('lon')),
    numberIn(element.getAttribute('lat')),
  ]
  if (!isPosition(position)) return null
  const elevation = numberIn(textOf(element, 'ele'))
  const time = Date.parse(textOf(element, 'time'))
  return {
    position,
    elevation: Number.isFinite(elevation) ? elevation : null,
    time: Number.isFinite(time) ? time : null,
  }
}

function numberIn(text: string | null): number {
  return text?.trim() ? Number(text) : Number.NaN
}

function measure(lines: TrackPoint[][]): Totals {
  return {
    distance: total(lines.map(lengthOf)),
    time: totalKnown(lines.map(timeOf)),
    climb: totalKnown(lines.map(climbOf)),
  }
}

function timeOf(points: TrackPoint[]): number | null {
  const times = points.flatMap(({ time }) => time ?? [])
  const elapsed = times.length > 1 ? times.at(-1)! - times[0] : 0
  return elapsed > 0 ? elapsed : null
}

function sum(paths: Totals[]): Totals {
  return {
    distance: total(paths.map(({ distance }) => distance)),
    time: totalKnown(paths.map(({ time }) => time)),
    climb: totalKnown(paths.map(({ climb }) => climb)),
  }
}

function totalKnown(values: (number | null)[]): number | null {
  const known = values.filter((value) => value !== null)
  return known.length > 0 ? total(known) : null
}

function total(values: number[]): number {
  return values.reduce((all, value) => all + value, 0)
}

function lengthOf(points: TrackPoint[]): number {
  let length = 0
  for (let index = 1; index < points.length; index++)
    length += metersBetween(points[index - 1].position, points[index].position)
  return length
}

function metersBetween(from: Position, to: Position): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const halfLat = Math.sin(radians(to[1] - from[1]) / 2)
  const halfLng = Math.sin(radians(to[0] - from[0]) / 2)
  const chord =
    halfLat ** 2 +
    Math.cos(radians(from[1])) * Math.cos(radians(to[1])) * halfLng ** 2
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(chord)))
}

function climbOf(points: TrackPoint[]): number | null {
  const heights = points.flatMap(({ elevation }) => elevation ?? [])
  if (heights.length < 2) return null
  let climb = 0
  let level = heights[0]
  for (const height of heights) {
    if (Math.abs(height - level) < CLIMB_STEP) continue
    climb += Math.max(0, height - level)
    level = height
  }
  return climb
}

function factsOf({ distance, time, climb }: Totals): MapFact[] {
  const facts: MapFact[] = [['Distance', formatDistance(distance)]]
  if (time !== null) facts.push(['Time', formatTime(time)])
  if (climb !== null) facts.push(['Climb', formatHeight(climb)])
  return facts
}

function formatDistance(meters: number): string {
  return meters < 999.5
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toFixed(1)} km`
}

function formatHeight(meters: number): string {
  return `${Math.round(meters)} m`
}

function formatTime(milliseconds: number): string {
  const minutes = Math.max(1, Math.round(milliseconds / 60_000))
  const hours = Math.floor(minutes / 60)
  if (hours === 0) return `${minutes} min`
  return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`
}
