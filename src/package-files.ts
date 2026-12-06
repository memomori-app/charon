import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AssetFolder } from './assets.ts'
import { CharonError } from './errors.ts'

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '..')

export function packagePath(name: string): string {
  return join(packageDir, name)
}

/** A stylesheet from the package's assets/css, its own imports inlined. */
export function stylesheet(name: string): string {
  return readFileSync(packagePath(join('assets/css', name)), 'utf8').replace(
    /^@import '([^']+)';\n/gm,
    (_, path: string) =>
      path.startsWith('./') ? stylesheet(path.slice(2)) : '',
  )
}

export function themeFonts(): string[] {
  return readdirSync(packagePath('assets/fonts')).filter((name) =>
    name.endsWith('.woff2'),
  )
}

export function themeFont(name: string): Uint8Array {
  return readFileSync(packagePath(join('assets/fonts', name)))
}

export function mathStylesheetUrl(): string {
  const require = createRequire(import.meta.url)
  const { version } = require('katex/package.json') as { version: string }
  return `https://cdn.jsdelivr.net/npm/katex@${version}/dist/katex.min.css`
}

export function docsClient(): string {
  const file = packagePath('dist/docs.js')
  if (!existsSync(file))
    throw new CharonError(
      `${file} is missing: build Charon with \`pnpm run build\` in its folder`,
    )
  return readFileSync(file, 'utf8')
}

export function assetFolder(dir: string, url: string): AssetFolder {
  return {
    url,
    has: (name) => existsSync(join(dir, name)),
    read: (name) => {
      try {
        return readFileSync(join(dir, name), 'utf8')
      } catch {
        return undefined
      }
    },
  }
}
