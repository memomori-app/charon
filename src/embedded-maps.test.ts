import { expect, onTestFinished, test, vi } from 'vitest'
import { Map as MapLibreMap, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { embeddedMaps } from './embedded-maps.ts'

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

const fuji = '{"type":"Point","coordinates":[138.7274,35.3606]}'
const tokyo = '{"type":"Point","coordinates":[139.7671,35.6812]}'

const block = (content: string) =>
  `<div class="geojson-map" data-content="${btoa(content)}"><pre>source</pre></div>`

function page(html: string) {
  const root = document.createElement('div')
  root.innerHTML = `<style>.geojson-map-frame { height: 300px }</style>${html}`
  document.body.append(root)
  onTestFinished(() => root.remove())
  return root
}

function rewrite(root: HTMLElement, html: string) {
  root.innerHTML = `<style>.geojson-map-frame { height: 300px }</style>${html}`
}

const loaded = (root: HTMLElement) =>
  expect
    .poll(
      () =>
        root.querySelector<HTMLElement>('.geojson-map-frame')?.dataset.loaded,
      { interval: 1, timeout: 10_000 },
    )
    .toBe('true')

test('a rendered geojson block becomes a map and survives a restyle', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)

  maps.take(root)

  await loaded(root)
  expect(root.querySelector('pre')).toBeNull()
  expect(root.querySelector('canvas')).not.toBeNull()

  maps.restyle({ ...offline, name: 'dark' })

  await loaded(root)
  expect(root.querySelectorAll('canvas')).toHaveLength(1)
})

test('a GPX block shows its distance, and an edit replaces it', async () => {
  const walk = (to: number) =>
    `<gpx><rte><rtept lat="35" lon="138"/><rtept lat="${to}" lon="138"/></rte></gpx>`
  const root = page(block(walk(35.1)))
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)
  const facts = () =>
    [...root.querySelectorAll('.geojson-map-facts')].map((el) => el.textContent)

  maps.take(root)
  await loaded(root)
  expect(facts()).toEqual(['Distance11.1 km'])

  rewrite(root, block(walk(35.2)))
  maps.take(root)
  await expect.poll(facts, { interval: 1 }).toEqual(['Distance22.2 km'])
})

test('a map outlives a rewrite of the page that keeps its source', async () => {
  const root = page(`<p>a</p>${block(fuji)}`)
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await loaded(root)
  const canvas = root.querySelector('canvas')

  rewrite(root, `<p>b</p>${block(fuji)}`)
  maps.take(root)

  expect(root.querySelector('canvas')).toBe(canvas)
  expect(root.querySelector('pre')).toBeNull()
})

test('an edited map keeps its canvas, fits its new shape and keeps its last valid shape through a typo', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await loaded(root)
  const canvas = root.querySelector('canvas')
  const fits = vi.spyOn(MapLibreMap.prototype, 'fitBounds')
  onTestFinished(() => fits.mockRestore())

  for (const html of [block(tokyo), block(tokyo.slice(0, -1))]) {
    rewrite(root, html)
    maps.take(root)

    expect(root.querySelector('canvas')).toBe(canvas)
    expect(root.querySelector('pre')).toBeNull()
    expect(
      root.querySelector<HTMLElement>('.geojson-map-frame')?.dataset.loaded,
    ).toBe('true')
  }
  await expect
    .poll(() => fits.mock.calls.map(([bounds]) => bounds), { interval: 1 })
    .toEqual([
      [
        [139.7671, 35.6812],
        [139.7671, 35.6812],
      ],
    ])
})

test('a map inserted above another leaves the other its own map', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await loaded(root)
  const canvas = root.querySelector('canvas')

  rewrite(root, `${block(tokyo)}${block(fuji)}`)
  maps.take(root)

  const [above, below] = root.querySelectorAll('.geojson-map-frame')
  expect(below.querySelector('canvas')).toBe(canvas)
  expect(above.querySelector('canvas')).not.toBe(canvas)
})

test('a map leaves with its block', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await loaded(root)

  rewrite(root, '<p>no map</p>')
  maps.take(root)
  rewrite(root, block(fuji))
  maps.take(root)

  await loaded(root)
  expect(root.querySelectorAll('canvas')).toHaveLength(1)
})

test('a block that is not GeoJSON stays as its source', () => {
  const root = page(block('{"name":"x"}'))
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)

  maps.take(root)

  expect(root.querySelector('pre')?.textContent).toBe('source')
  expect(root.querySelector('.geojson-map-frame')).toBeNull()
})

test('a map whose style fails to load falls back to its source, and stays there', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps('/no-such-map-style.json', { workerUrl })
  onTestFinished(maps.remove)

  maps.take(root)

  await expect
    .poll(() => root.querySelector('pre')?.textContent, {
      interval: 1,
      timeout: 10_000,
    })
    .toBe(fuji)
  expect(root.querySelector('.geojson-map-frame')).toBeNull()

  rewrite(root, block(fuji))
  maps.take(root)

  expect(root.querySelector('pre')?.textContent).toBe('source')
})

test('a failed map does not keep a different source from drawing', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps('/no-such-map-style.json', { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await expect
    .poll(() => root.querySelector('pre')?.textContent, {
      interval: 1,
      timeout: 10_000,
    })
    .toBe(fuji)

  maps.restyle(offline)
  rewrite(root, block(tokyo))
  maps.take(root)

  await loaded(root)
})

test('a failed map tries again when the style changes', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps('/no-such-map-style.json', { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await expect
    .poll(() => root.querySelector('pre')?.textContent, {
      interval: 1,
      timeout: 10_000,
    })
    .toBe(fuji)

  maps.restyle(offline)

  await loaded(root)
  expect(root.querySelector('pre')).toBeNull()
  expect(root.querySelectorAll('canvas')).toHaveLength(1)
})

test('a failed map tries again in the place a rewrite of the page gave it', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps('/no-such-map-style.json', { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await expect
    .poll(() => root.querySelector('pre')?.textContent, {
      interval: 1,
      timeout: 10_000,
    })
    .toBe(fuji)
  rewrite(root, `<p>a</p>${block(fuji)}`)
  maps.take(root)

  maps.restyle(offline)

  await loaded(root)
  expect(root.querySelector('pre')).toBeNull()
  expect(
    root.querySelector('.geojson-map-frame')?.previousElementSibling?.tagName,
  ).toBe('P')
})

test('a page of many maps keeps only a few drawn, and draws one again on return', async () => {
  const points = Array.from(
    { length: 9 },
    (_, at) => `{"type":"Point","coordinates":[${130 + at},35]}`,
  )
  const root = page(
    points
      .map((point) => `<div style="height: 2000px">${block(point)}</div>`)
      .join(''),
  )
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  const frames = [...root.querySelectorAll<HTMLElement>('.geojson-map-frame')]
  const reach = async (frame: HTMLElement) => {
    frame.scrollIntoView()
    await expect
      .poll(() => frame.dataset.loaded, { interval: 1, timeout: 10_000 })
      .toBe('true')
  }

  for (const frame of frames) await reach(frame)
  expect(root.querySelectorAll('canvas')).toHaveLength(6)
  expect(frames[0].querySelector('canvas')).toBeNull()

  await reach(frames[0])
  expect(root.querySelectorAll('canvas')).toHaveLength(6)
})
