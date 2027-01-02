import { expect, test } from 'vitest'
import { parseMap } from './map-source.ts'

const gpx = (body: string) =>
  `<?xml version="1.0"?>\n<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`

const point = (lat: number, lon: number, ele?: number, time?: string) =>
  `<trkpt lat="${lat}" lon="${lon}">${ele === undefined ? '' : `<ele>${ele}</ele>`}${time ? `<time>${time}</time>` : ''}</trkpt>`

const track = (...segments: string[][]) =>
  `<trk><name>Ridge</name>${segments.map((points) => `<trkseg>${points.join('')}</trkseg>`).join('')}</trk>`

function parsed(text: string) {
  const map = parseMap(text)
  if (!map.ok) throw new Error(map.error)
  return map
}

test('a GPX track becomes a line with its distance, time and climb', () => {
  const map = parsed(
    gpx(
      track([
        point(35, 138, 100, '2026-08-10T00:00:00Z'),
        point(35.01, 138, 200, '2026-08-10T01:30:00Z'),
      ]),
    ),
  )

  expect(map.bounds).toEqual([
    [138, 35],
    [138, 35.01],
  ])
  expect(map.facts).toEqual([
    ['Distance', '1.1 km'],
    ['Time', '1 h 30 min'],
    ['Climb', '100 m'],
  ])
  expect(map.collection.features[0]).toMatchObject({
    geometry: {
      coordinates: [
        [
          [138, 35],
          [138, 35.01],
        ],
      ],
    },
    properties: { Name: 'Ridge', Distance: '1.1 km' },
  })
})

test('the gap between two segments of a track adds no distance, time or climb', () => {
  const map = parsed(
    gpx(
      track(
        [
          point(35, 138, 10, '2026-08-11T09:00:00Z'),
          point(35.01, 138, 10, '2026-08-11T09:20:00Z'),
        ],
        [
          point(36, 138, 900, '2026-08-10T09:00:00Z'),
          point(36.01, 138, 900, '2026-08-10T09:10:00Z'),
        ],
      ),
    ),
  )

  expect(map.facts).toEqual([
    ['Distance', '2.2 km'],
    ['Time', '30 min'],
    ['Climb', '0 m'],
  ])
})

test('small jumps in GPS height do not add up to a climb', () => {
  const heights = Array.from(
    { length: 200 },
    (_, index) => 100 + (index % 2) * 3,
  )
  const map = parsed(
    gpx(
      track(
        heights.map((height, index) => point(35 + index / 1e5, 138, height)),
      ),
    ),
  )

  expect(map.facts).toContainEqual(['Climb', '0 m'])
})

test('a slow climb with shaky GPS heights counts once', () => {
  const map = parsed(
    gpx(
      track(
        Array.from({ length: 1001 }, (_, index) =>
          point(35 + index / 1e5, 138, index / 10 + (index % 2) * 3),
        ),
      ),
    ),
  )

  expect(map.facts).toContainEqual(['Climb', '100 m'])
})

test('a track without heights or times shows only its distance', () => {
  const map = parsed(gpx(track([point(35, 138), point(35.001, 138)])))

  expect(map.facts).toEqual([['Distance', '111 m']])
})

test('a planned route counts only when no track was recorded', () => {
  const route =
    '<rte><rtept lat="35" lon="138"/><rtept lat="35.1" lon="138"/></rte>'

  expect(parsed(gpx(route)).facts).toEqual([['Distance', '11.1 km']])
  const both = parsed(gpx(route + track([point(35, 138), point(35.001, 138)])))
  expect(both.facts).toEqual([['Distance', '111 m']])
  expect(both.collection.features).toHaveLength(2)
})

test('a route is dashed, so it reads apart from a recorded track', () => {
  const route =
    '<rte><rtept lat="35" lon="138"/><rtept lat="35.1" lon="138"/></rte>'
  const map = parsed(gpx(route + track([point(35, 138), point(35.001, 138)])))

  expect(
    map.collection.features.map(
      ({ properties }) => properties?.['stroke-style'],
    ),
  ).toEqual([undefined, 'dashed'])
})

test('a track over the 180° line is cut there and keeps a small map', () => {
  const map = parsed(gpx(track([point(-17, 179.5), point(-18, -179.5)])))

  expect(map.collection.features[0].geometry).toEqual({
    type: 'MultiLineString',
    coordinates: [
      [
        [179.5, -17],
        [180, -17.5],
      ],
      [
        [-180, -17.5],
        [-179.5, -18],
      ],
    ],
  })
  expect(map.bounds).toEqual([
    [179.5, -18],
    [180.5, -17],
  ])
})

test('waypoints become named pins, and points without a place are left out', () => {
  const map = parsed(
    gpx(
      '<wpt lat="35.36" lon="138.73"><ele>3776.2</ele><name>Summit &amp; hut</name></wpt><wpt lat="" lon="138"/><wpt lat="99" lon="138"/>',
    ),
  )

  expect(map.collection.features).toEqual([
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [138.73, 35.36] },
      properties: { Name: 'Summit & hut', Elevation: '3776 m' },
    },
  ])
  expect(map.facts).toEqual([])
})

test('GPX keeps its meaning however its XML is written', () => {
  const map = parsed(`<?xml version='1.0' encoding="UTF-8"?>
<!DOCTYPE gpx [<!ENTITY x "y">]>
<!-- <gpx> -->
<g:gpx xmlns:g = "http://www.topografix.com/GPX/1/1" note="a > b">
  <g:metadata><g:name>Not this</g:name></g:metadata>
  <g:wpt
    lon = '138.5'
    note="lat='1'"
    lat="35"
  ><!-- <name>Nor this</name> --><g:name><![CDATA[A <b> & C]]> &#x5c71;&#23665;</g:name
  ></g:wpt>
</g:gpx>
`)
  expect(map.collection.features).toMatchObject([
    {
      geometry: { coordinates: [138.5, 35] },
      properties: { Name: 'A <b> & C 山山' },
    },
  ])
})

test.each([
  '<gpx',
  '<gpx>',
  '<gpx><wpt lat="1" lon="2"></gpx>',
  '<gpx></gpx></gpx>',
  '<gpx/><gpx/>',
  '<gpx/>text',
  '<gpx><wpt lat="1" lon=2/></gpx>',
])('%s is not valid XML', (text) => {
  expect(parseMap(text)).toMatchObject({
    ok: false,
    error: expect.stringMatching(/not valid XML/),
  })
})

test('text that is no map says why', () => {
  expect(parseMap(' \n')).toEqual({ ok: false, error: 'This map is empty.' })
  expect(parseMap('<gpx><trk></gpx>')).toEqual({
    ok: false,
    error: 'This is not valid XML.',
  })
  expect(parseMap('<html/>')).toMatchObject({
    ok: false,
    error: expect.stringMatching(/not GPX/),
  })
  expect(parseMap('{')).toMatchObject({
    ok: false,
    error: expect.stringMatching(/not valid JSON/),
  })
})
