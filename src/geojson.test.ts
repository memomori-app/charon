import { describe, expect, test } from 'vitest'
import { parseGeoJSON } from './geojson.ts'

describe('parseGeoJSON', () => {
  test('a bare geometry becomes a one-feature collection with its bounds', () => {
    const parsed = parseGeoJSON(
      JSON.stringify({
        type: 'LineString',
        coordinates: [
          [139.7, 35.6],
          [138.7, 35.3],
        ],
      }),
    )

    expect(parsed.ok && parsed.collection.features).toHaveLength(1)
    expect(parsed.ok && parsed.bounds).toEqual([
      [138.7, 35.3],
      [139.7, 35.6],
    ])
  })

  test('bounds skip out-of-range and nested-collection quirks without throwing', () => {
    const parsed = parseGeoJSON(
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: null, properties: {} },
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [500, 10] },
          },
          {
            type: 'Feature',
            geometry: {
              type: 'GeometryCollection',
              geometries: [{ type: 'Point', coordinates: [10, 20] }],
            },
          },
          { type: 'Bogus' },
        ],
      }),
    )

    expect(parsed.ok && parsed.collection.features).toHaveLength(3)
    expect(parsed.ok && parsed.bounds).toEqual([
      [10, 20],
      [10, 20],
    ])
  })

  test('bounds take the short way around the world, unless a line goes the long way', () => {
    const bounds = (type: string) => {
      const coordinates = [
        [178, -18],
        [-175, -21],
      ]
      const parsed = parseGeoJSON(JSON.stringify({ type, coordinates }))
      return parsed.ok && parsed.bounds
    }

    expect(bounds('MultiPoint')).toEqual([
      [178, -21],
      [185, -18],
    ])
    expect(bounds('LineString')).toEqual([
      [-175, -21],
      [178, -18],
    ])
  })

  test('a file from anywhere leaves only shapes a map can draw', () => {
    const shapes = (...geometries: unknown[]) => {
      const parsed = parseGeoJSON(
        JSON.stringify({ type: 'GeometryCollection', geometries }),
      )
      const geometry = parsed.ok && parsed.collection.features[0].geometry
      return geometry && geometry.type === 'GeometryCollection'
        ? geometry.geometries
        : null
    }
    const line = {
      type: 'LineString',
      coordinates: [
        [1, 2],
        [3, 4, 5],
      ],
    }

    expect(shapes(line)).toEqual([line])
    expect(
      shapes(
        {
          type: 'LineString',
          coordinates: [[1, 2], null, ['3', 4], [3, 4, 5]],
        },
        { type: 'Polygon', coordinates: [1, 2] },
        { type: 'Point', coordinates: null },
        { type: 'Circle', coordinates: [1, 2] },
        null,
      ),
    ).toEqual([line, { type: 'Polygon', coordinates: [] }])
  })

  test('collections inside collections do not run out of stack', () => {
    const nested = (depth: number) =>
      '{"type":"GeometryCollection","geometries":['.repeat(depth) +
      '{"type":"Point","coordinates":[1,2]}' +
      ']}'.repeat(depth)
    const boundsAt = (depth: number) => {
      const parsed = parseGeoJSON(nested(depth))
      return parsed.ok && parsed.bounds
    }

    expect(boundsAt(5)).toEqual([
      [1, 2],
      [1, 2],
    ])
    expect(boundsAt(50_000)).toBe(null)
  })

  test('json that is not geojson explains what is missing', () => {
    expect(parseGeoJSON('{"name":"x"}')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/not GeoJSON/),
    })
    expect(parseGeoJSON('{')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/not valid JSON/),
    })
  })
})
