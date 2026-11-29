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

test('a map outlives a rewrite of the page, follows edits to its block and keeps its last valid shape through a typo', async () => {
  const root = page(`<p>a</p>${block(fuji)}`)
  const maps = embeddedMaps(offline, { workerUrl })
  onTestFinished(maps.remove)
  maps.take(root)
  await loaded(root)
  const canvas = root.querySelector('canvas')

  for (const html of [
    `<p>b</p>${block(fuji)}`,
    `<p>b</p>${block(tokyo)}`,
    `<p>b</p>${block(tokyo.slice(0, -1))}`,
  ]) {
    rewrite(root, html)
    maps.take(root)

    expect(root.querySelector('canvas')).toBe(canvas)
    expect(root.querySelector('pre')).toBeNull()
  }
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
