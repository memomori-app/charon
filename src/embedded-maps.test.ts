import { expect, onTestFinished, test } from 'vitest'
import type { StyleSpecification } from 'maplibre-gl'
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

test('a map whose source changes draws afresh', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await loaded(root)
  const canvas = root.querySelector('canvas')

  rewrite(root, block(tokyo))
  maps.take(root)

  await loaded(root)
  expect(root.querySelectorAll('canvas')).toHaveLength(1)
  expect(root.querySelector('canvas')).not.toBe(canvas)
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

test('a map whose source turns invalid shows the source, not the old map', async () => {
  const root = page(block(fuji))
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await loaded(root)

  rewrite(root, block(fuji.slice(0, -1)))
  maps.take(root)

  expect(root.querySelector('.geojson-map-frame')).toBeNull()
  expect(root.querySelector('pre')?.textContent).toBe('source')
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
