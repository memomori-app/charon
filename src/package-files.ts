import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AssetFolder } from './assets.ts'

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

export function mathStylesheetUrl(): string {
  const require = createRequire(import.meta.url)
  const { version } = require('katex/package.json') as { version: string }
  return `https://cdn.jsdelivr.net/npm/katex@${version}/dist/katex.min.css`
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
