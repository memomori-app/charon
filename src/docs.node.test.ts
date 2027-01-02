import { globSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { frontmatterFields } from './frontmatter.ts'

test.each(globSync('docs/**/*.md'))('the frontmatter of %s parses', (page) => {
  expect(() => frontmatterFields(readFileSync(page, 'utf8'))).not.toThrow()
})
