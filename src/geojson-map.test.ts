import { expect, onTestFinished, test } from 'vitest'
import type { StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import {
  drawGeojsonMap,
  geojsonPicture,
  PLAIN_STYLE,
  type GeojsonMap,
} from './geojson-map.ts'
import { parseGeoJSON } from './geojson.ts'

const offline: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#eef' },
    },
  ],
}

const parsed = parseGeoJSON('{"type":"Point","coordinates":[138.7274,35.3606]}')
if (!parsed.ok) throw new Error(parsed.error)
const fuji = parsed

function frame(color?: string) {
  const el = document.createElement('div')
  el.style.height = '300px'
  el.style.color = 'rgb(10, 20, 30)'
  if (color) el.style.setProperty('--charon-map-features', color)
  document.body.append(el)
  onTestFinished(() => el.remove())
  return el
}

function draw(
  el: HTMLElement,
  style: StyleSpecification = offline,
  onStyleError?: () => void,
) {
  let loaded: (map: GeojsonMap) => void = () => {}
  const load = new Promise<GeojsonMap>((resolve) => (loaded = resolve))
  const map = drawGeojsonMap(el, {
    workerUrl,
    style,
    collection: fuji.collection,
    bounds: fuji.bounds,
    onLoad: loaded,
    onStyleError,
  })
  onTestFinished(() => map.remove())
  return { map, load }
}

const pointColor = (map: GeojsonMap) =>
  (map.getPaintProperty('geojson-point', 'circle-color') as unknown[])[2]

test('features take their color from --charon-map-features', async () => {
  const map = await draw(frame('rgb(1, 2, 3)')).load

  expect(pointColor(map)).toBe('rgb(1, 2, 3)')
})

test('features on a page without charon.css get a color of their own, not the text color', async () => {
  const map = await draw(frame()).load

  expect(pointColor(map)).toMatch(/^rgb\(/)
  expect(pointColor(map)).not.toBe('rgb(10, 20, 30)')
})

test('a tile that fails after the style loads is no style error', async () => {
  const styleErrors: unknown[] = []
  const tileErrors: unknown[] = []
  const { map, load } = draw(
    frame(),
    {
      ...offline,
      sources: {
        broken: {
          type: 'raster',
          tiles: ['http://127.0.0.1:9/{z}/{x}/{y}.png'],
          tileSize: 256,
        },
      },
      layers: [
        ...offline.layers,
        { id: 'broken', type: 'raster', source: 'broken' },
      ],
    },
    () => styleErrors.push('style'),
  )
  map.on('error', (error) => tileErrors.push(error))

  await load
  await expect
    .poll(() => tileErrors.length, { interval: 1, timeout: 10_000 })
    .toBeGreaterThan(0)
  expect(styleErrors).toEqual([])
})

test('a click before the style loads is no style error', async () => {
  let failed = 0
  const { map, load } = draw(frame(), offline, () => failed++)
  const canvas = map.getCanvas()
  const { left, top } = canvas.getBoundingClientRect()
  for (const type of ['mousedown', 'mouseup', 'click'])
    canvas.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        clientX: left + 20,
        clientY: top + 20,
      }),
    )
  await load
  expect(failed).toBe(0)
})

const picture = (style: string | StyleSpecification) =>
  geojsonPicture({
    workerUrl,
    style,
    collection: fuji.collection,
    bounds: fuji.bounds,
    width: 200,
    height: 100,
    pixelRatio: 3,
  })

test('a picture of a map shows its features at the size and sharpness asked for', async () => {
  const drawn = await picture(PLAIN_STYLE)

  const img = new Image()
  img.src = drawn!.src
  await img.decode()
  expect([img.naturalWidth, img.naturalHeight]).toEqual([600, 300])
  const context = new OffscreenCanvas(600, 300).getContext('2d')!
  context.drawImage(img, 0, 0)
  const pixel = (x: number, y: number) => [
    ...context.getImageData(x, y, 1, 1).data,
  ]
  expect(pixel(10, 290)).toEqual([245, 245, 245, 255])
  expect(pixel(300, 150)).not.toEqual([245, 245, 245, 255])
  expect(document.querySelector('.maplibregl-map')).toBeNull()
})

test('a map whose style cannot load has no picture', async () => {
  expect(await picture('/missing-style.json')).toBeNull()
})
