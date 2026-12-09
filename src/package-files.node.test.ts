import { expect, test } from 'vitest'
import { mathFonts, mathStylesheet } from './package-files.ts'

test("KaTeX's stylesheet loads only the woff2 fonts that ship with it", () => {
  const fonts = Object.keys(mathFonts())
  expect(fonts.length).toBeGreaterThan(0)
  const urls = [...mathStylesheet().matchAll(/url\(([^)]*)\)/g)].map(
    ([, url]) => url,
  )
  expect(new Set(urls)).toEqual(new Set(fonts.map((name) => `fonts/${name}`)))
  expect(mathStylesheet((name) => `/math/${name}`)).toContain(
    `src:url(/math/${fonts[0]}) format("woff2")`,
  )
})
