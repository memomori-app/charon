import {
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import '../assets/css/map.css'
import type { FeatureCollection } from 'geojson'
import type { Bounds, MapFact } from './geojson.ts'
import type { MapStyle } from './map-style.ts'

export { PLAIN_STYLE, tileStyle, type MapStyle } from './map-style.ts'

const SOURCE = 'geojson'
const LAYERS = ['geojson-fill', 'geojson-line', 'geojson-point']
const STYLE_PROPERTIES = new Set([
  'fill',
  'fill-opacity',
  'marker-color',
  'marker-size',
  'marker-symbol',
  'stroke',
  'stroke-opacity',
  'stroke-style',
  'stroke-width',
])
const LABEL_FONT = 'Noto Sans Regular'

export type GeojsonMap = MapLibreMap

const PADDING = 40
const MARKER_ROOM = 24
const NARROW = 640
const WORLD = { center: [0, 20] as [number, number], zoom: 1 }

export function drawGeojsonMap(
  container: HTMLElement,
  options: {
    workerUrl: string
    style: MapStyle
    collection: FeatureCollection
    bounds: Bounds | null
    facts?: MapFact[]
    cooperativeGestures?: boolean
    zoomButtons?: boolean
    onLoad?: (map: GeojsonMap) => void
    onStyleError?: () => void
  },
): GeojsonMap {
  const { style, collection, bounds } = options
  setWorkerUrl(new URL(options.workerUrl, location.href).href)
  const map = new MapLibreMap({
    container,
    style,
    attributionControl: { compact: true },
    cooperativeGestures: options.cooperativeGestures ?? false,
  })

  if (options.zoomButtons ?? true)
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
  showFacts(map, options.facts)
  fitGeojson(map, bounds)
  const styleFailed = () => options.onStyleError?.()
  map.on('error', styleFailed)
  map.once('style.load', () => map.off('error', styleFailed))
  map.on('load', () => {
    addFeatureLayers(map, collection, {
      color: resolveColor(container, FEATURE_COLOR, '#8b5cf6'),
      text: resolveColor(container, 'var(--map-ink)', '#262626'),
      halo: resolveColor(container, 'var(--map-surface)', '#fcfcfc'),
    })
    showProperties(map)
    options.onLoad?.(map)
  })
  return map
}

/**
 * Draws a map off the screen in light colors, for paper. Resolves to null when
 * the style or its tiles cannot load in time.
 */
export async function geojsonPicture(options: {
  workerUrl: string
  style: MapStyle
  collection: FeatureCollection
  bounds: Bounds | null
  width: number
  height: number
  pixelRatio?: number
  waitMs?: number
}): Promise<{ src: string; credit: string } | null> {
  const { width, height, pixelRatio = 2, waitMs = 15_000, ...drawn } = options
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;color-scheme:light`
  document.body.append(host)
  let map: GeojsonMap | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), waitMs)
      map = drawGeojsonMap(host, {
        ...drawn,
        zoomButtons: false,
        onStyleError: () => resolve(null),
        onLoad: (map) => {
          map.setPixelRatio(pixelRatio)
          map.once('idle', () => {
            // The canvas holds its pixels only while the map draws a frame.
            map.once('render', () =>
              resolve({
                src: map.getCanvas().toDataURL('image/png'),
                credit:
                  host.querySelector('.maplibregl-ctrl-attrib-inner')
                    ?.textContent ?? '',
              }),
            )
            map.triggerRepaint()
          })
        },
      })
    })
  } finally {
    clearTimeout(timer)
    map?.remove()
    host.remove()
  }
}

function showProperties(map: GeojsonMap) {
  map.on('click', (event) => {
    const feature = map.queryRenderedFeatures(event.point, {
      layers: LAYERS,
    })[0]
    const entries = Object.entries(feature?.properties ?? {}).filter(
      ([key]) => !STYLE_PROPERTIES.has(key),
    )
    if (entries.length === 0) return
    new Popup({ maxWidth: '320px' })
      .setLngLat(event.lngLat)
      .setDOMContent(propertyList(entries))
      .addTo(map)
  })
  for (const layer of LAYERS) {
    map.on('mouseenter', layer, () => {
      map.getCanvas().style.cursor = 'pointer'
    })
    map.on('mouseleave', layer, () => {
      map.getCanvas().style.cursor = ''
    })
  }
}

export function setGeojson(
  map: GeojsonMap,
  collection: FeatureCollection,
  facts?: MapFact[],
) {
  map.getSource<GeoJSONSource>(SOURCE)?.setData(collection)
  showFacts(map, facts)
}

const FACTS_CLASS = 'geojson-map-facts'

function showFacts(map: GeojsonMap, facts: MapFact[] = []) {
  const corner = map
    .getContainer()
    .querySelector<HTMLElement>('.maplibregl-ctrl-top-left')
  corner?.querySelector(`.${FACTS_CLASS}`)?.remove()
  if (!corner || facts.length === 0) return
  const box = document.createElement('div')
  box.className = `maplibregl-ctrl maplibregl-ctrl-group ${FACTS_CLASS}`
  box.append(propertyList(facts))
  corner.append(box)
}

export function fitGeojson(map: GeojsonMap, bounds: Bounds | null) {
  if (bounds)
    map.fitBounds(bounds, {
      maxZoom: 15,
      padding: {
        top: topPadding(map),
        right: rightPadding(map),
        bottom: PADDING,
        left: PADDING,
      },
      animate: false,
    })
  else map.jumpTo(WORLD)
}

function topPadding(map: GeojsonMap): number {
  const container = map.getContainer()
  if (container.clientWidth >= NARROW) return PADDING
  const box = container.querySelector<HTMLElement>(`.${FACTS_CLASS}`)
  return PADDING + (box?.offsetHeight ?? 0)
}

function rightPadding(map: GeojsonMap): number {
  const buttons = map
    .getContainer()
    .querySelector<HTMLElement>('.maplibregl-ctrl-top-right')
  return Math.max(PADDING, (buttons?.offsetWidth ?? 0) + MARKER_ROOM)
}

function addFeatureLayers(
  map: MapLibreMap,
  collection: FeatureCollection,
  { color, ...ink }: { color: string; text: string; halo: string },
) {
  const colorOf = (property: string): ExpressionSpecification => [
    'to-color',
    ['get', property],
    color,
  ]
  const geometryIn = (types: string[]): ExpressionSpecification => [
    'in',
    ['geometry-type'],
    ['literal', types],
  ]

  map.addSource(SOURCE, { type: 'geojson', data: collection })
  map.addLayer({
    id: 'geojson-fill',
    type: 'fill',
    source: SOURCE,
    filter: geometryIn(['Polygon', 'MultiPolygon']),
    paint: { 'fill-color': colorOf('fill'), 'fill-opacity': 0.2 },
  })
  map.addLayer({
    id: 'geojson-line',
    type: 'line',
    source: SOURCE,
    filter: geometryIn([
      'LineString',
      'MultiLineString',
      'Polygon',
      'MultiPolygon',
    ]),
    paint: {
      'line-color': colorOf('stroke'),
      'line-width': 2,
      'line-dasharray': [
        'case',
        ['==', ['get', 'stroke-style'], 'dashed'],
        ['literal', [3, 2]],
        ['literal', [1, 0]],
      ],
    },
  })
  map.addLayer({
    id: 'geojson-point',
    type: 'circle',
    source: SOURCE,
    filter: geometryIn(['Point', 'MultiPoint']),
    paint: {
      'circle-color': colorOf('marker-color'),
      'circle-radius': 6,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  })
  if (map.getStyle().glyphs) addPointNames(map, geometryIn, ink)
}

function addPointNames(
  map: MapLibreMap,
  geometryIn: (types: string[]) => ExpressionSpecification,
  { text, halo }: { text: string; halo: string },
) {
  map.addLayer({
    id: 'geojson-name',
    type: 'symbol',
    source: SOURCE,
    filter: geometryIn(['Point', 'MultiPoint']),
    layout: {
      'text-field': [
        'to-string',
        ['coalesce', ['get', 'Name'], ['get', 'name'], ['get', 'title'], ''],
      ],
      'text-font': [LABEL_FONT],
      'text-size': 12,
      'text-max-width': 10,
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      'text-radial-offset': 0.9,
      'text-justify': 'auto',
    },
    paint: {
      'text-color': text,
      'text-halo-color': halo,
      'text-halo-width': 1.5,
    },
  })
}

const FEATURE_COLOR =
  'var(--charon-map-features, light-dark(oklch(62.7% 0.265 303.9), oklch(71.4% 0.203 305.504)))'

function resolveColor(
  element: HTMLElement,
  color: string,
  fallback: string,
): string {
  const probe = document.createElement('span')
  probe.style.color = color
  element.append(probe)
  const computed = getComputedStyle(probe).color
  probe.remove()

  const context = document.createElement('canvas').getContext('2d')
  if (!context) return fallback
  context.fillStyle = computed
  context.fillRect(0, 0, 1, 1)
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data
  return `rgb(${r}, ${g}, ${b})`
}

function propertyList(entries: [string, unknown][]): HTMLElement {
  const list = document.createElement('dl')
  list.style.cssText =
    'display:grid;grid-template-columns:auto 1fr;gap:0.25rem 0.75rem;margin:0;font-size:0.75rem;line-height:1rem'
  for (const [key, value] of entries) {
    const term = document.createElement('dt')
    term.style.cssText = 'margin:0;font-weight:600'
    term.textContent = key
    const detail = document.createElement('dd')
    detail.style.cssText = 'margin:0;overflow-wrap:break-word'
    detail.textContent =
      typeof value === 'string' ? value : JSON.stringify(value)
    list.append(term, detail)
  }
  return list
}
