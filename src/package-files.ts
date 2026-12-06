import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AssetFolder } from './assets.ts'

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '..')

function packagePath(name: string): string {
  return join(packageDir, name)
}

/**
 * A stylesheet with its imports inlined: `./` ones beside it, and packages
 * such as `@memomori-app/charon/styles.css` from where it sits. KaTeX's CSS is
 * left out: pages link it from its CDN, see `mathStylesheetUrl`.
 */
export function inlineStylesheet(file: string): string {
  return readFileSync(file, 'utf8').replace(
    /^@import '([^']+)';\n/gm,
    (_, path: string) => {
      if (path.startsWith('katex/')) return ''
      return inlineStylesheet(
        path.startsWith('./')
          ? resolve(dirname(file), path)
          : createRequire(file).resolve(path),
      )
    },
  )
}

/** A stylesheet from Charon's assets/css, its imports inlined. */
export function stylesheet(name: string): string {
  return inlineStylesheet(packagePath(join('assets/css', name)))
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
