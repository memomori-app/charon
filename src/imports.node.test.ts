import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const src = new URL('./', import.meta.url)

test('no module imports through a bundler query, so a Vite app can prebundle the published package', () => {
  const queried = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts') && !name.includes('.test.'))
    .flatMap((name) =>
      [
        ...readFileSync(new URL(name, src), 'utf8').matchAll(
          /(?:from|import)\s*\(?\s*['"]([^'"]*\?[^'"]*)['"]/g,
        ),
      ].map((match) => `${name}: ${match[1]}`),
    )
  expect(queried).toEqual([])
})
