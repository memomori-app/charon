import { expect, test } from 'vitest'
import {
  checkPly,
  checkStl,
  checkThreeMf,
  modelFormat,
} from './model-source.ts'

const bytesOf = (text: string) => new TextEncoder().encode(text)

function binaryStl(header: string, triangles = 2, after = 0) {
  const bytes = new Uint8Array(84 + triangles * 50 + after)
  bytes.set(bytesOf(header))
  new DataView(bytes.buffer).setUint32(80, triangles, true)
  return bytes
}

const facet = 'facet normal 0 0 1\nouter loop\nendloop\nendfacet\n'

test.each([
  ['a GLB file', bytesOf('glTF'), 'glb'],
  ['a 3MF file', bytesOf('PK\x03\x04'), '3mf'],
  ['a PLY file', bytesOf('ply\nformat ascii 1.0\n'), 'ply'],
  ['an OBJ file', bytesOf('# a board\nv 0 0 0\n'), 'obj'],
  ['an OBJ file with a solid in it', bytesOf('# solid\nv 0 0 0\n'), 'obj'],
  ['an STL file in text', bytesOf(`solid board\n${facet}`), 'stl'],
  ['one that starts with a mark', bytesOf('\ufeffsolid board\n'), 'stl'],
  ['a binary STL file', binaryStl('made by'), 'stl'],
  ['one that calls itself solid', binaryStl('solid'), 'stl'],
  ['one with more after it', binaryStl('made by', 2, 7), 'stl'],
  ['one that was cut off', binaryStl('made by').slice(0, 120), null],
  ['words', bytesOf('very v. good, not a model'.repeat(9)), null],
  ['nothing', new Uint8Array(), null],
])('%s', (_name, bytes, format) => {
  expect(modelFormat(bytes)).toBe(format)
})

test('a tiny file that asks for billions of triangles is not an STL file', () => {
  expect(modelFormat(bytesOf('#      solid '.padEnd(84)))).toBe(null)
})

test('an STL file in text with several solids can be read, one left open a million times not', () => {
  checkStl(bytesOf(`solid solid\n${facet}endsolid solid\n`.repeat(20_000)))

  expect(() => checkStl(bytesOf('solid '.repeat(200_000)))).toThrow()
  expect(() =>
    checkStl(bytesOf(`solid ${'facet '.repeat(200_000)}endsolid`)),
  ).toThrow()
})

test('a PLY file may list only things with something in them', () => {
  const ply = (elements: string) =>
    bytesOf(`ply\nformat ascii 1.0\n${elements}end_header\n`)

  checkPly(ply('element vertex 9\nproperty float x\nelement face 0\n'))
  expect(() => checkPly(ply('element vertex 2000000000\n'))).toThrow()
  expect(() =>
    checkPly(ply('element a 2000000000\nelement b 1\nproperty float x\n')),
  ).toThrow()
  expect(() => checkPly(bytesOf('ply\nelement vertex 1\n'))).toThrow()
})

type Entry = { name: string; originalSize: number; text?: string }

const unzipped =
  (entries: Entry[]): Parameters<typeof checkThreeMf>[1] =>
  (_bytes, { filter }) =>
    Object.fromEntries(
      entries
        .filter((entry) => filter({ ...entry, size: 1 }))
        .map(({ name, text = '' }) => [name, bytesOf(text)]),
    )

const checkModels = (...texts: string[]) =>
  checkThreeMf(
    new Uint8Array(),
    unzipped(
      texts.map((text, index) => ({
        name: index ? `3D/Objects/${index}.model` : '3D/main.model',
        originalSize: text.length,
        text,
      })),
    ),
  )

test('a 3MF file that unpacks to too much is refused before it is unpacked', () => {
  const check = (entries: Entry[]) =>
    checkThreeMf(new Uint8Array(), unzipped(entries))
  const entry = { name: 'Metadata/plate.png', originalSize: 1e6 }

  check([entry])
  expect(() => check(Array(200).fill(entry))).toThrow('unpacks')
  expect(() =>
    check(Array(20_000).fill({ ...entry, originalSize: 1 })),
  ).toThrow('unpacks')
})

test('a 3MF file may use its objects again, also from another file', () => {
  const use = '<component objectid="7"/>'
  checkModels(
    `<model><object id="1" name="a > b"><components>${use.repeat(9)}</components></object><build><item objectid="1"/></build></model>`,
    '<model><object id="7"><mesh/></object></model>',
  )
})

test('a 3MF file whose objects multiply, or hold themselves, is refused', () => {
  const nested = (prefix = '') =>
    Array.from({ length: 30 }, (_, index) => {
      const held = `<${prefix}component name=" objectid='30'" objectid='${index}'/>`
      return `<${prefix}object id="${index + 1}">${index ? held.repeat(4) : ''}</${prefix}object>`
    }).join('')

  expect(() => checkModels(nested())).toThrow('too often')
  expect(() => checkModels(nested('m:'))).toThrow('too often')
  expect(() =>
    checkModels('<object id="1"><component objectid="1"/></object>'),
  ).toThrow()
  expect(() =>
    checkModels(
      '<!DOCTYPE m [<!ENTITY c "x">]><object id="1"/><item objectid="1"/>',
    ),
  ).toThrow('DOCTYPE')
})
