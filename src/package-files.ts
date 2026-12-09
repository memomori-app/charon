import { existsSync, readdirSync, readFileSync } from 'node:fs'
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
 * left out: its fonts sit beside it, so pages load `mathStylesheet` on its own.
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

/**
 * @deprecated KaTeX's stylesheet on jsDelivr. Serve `mathStylesheet` and
 * `mathFonts` from your own site instead.
 */
export function mathStylesheetUrl(): string {
  const require = createRequire(import.meta.url)
  const { version } = require('katex/package.json') as { version: string }
  return `https://cdn.jsdelivr.net/npm/katex@${version}/dist/katex.min.css`
}

function katexFile(name: string): string {
  return join(
    dirname(createRequire(import.meta.url).resolve('katex/package.json')),
    'dist',
    name,
  )
}

/** KaTeX's woff2 fonts, by file name, for `mathStylesheet` to load. */
export function mathFonts(): Record<string, Uint8Array> {
  const folder = katexFile('fonts')
  return Object.fromEntries(
    readdirSync(folder)
      .filter((name) => name.endsWith('.woff2'))
      .map((name) => [name, readFileSync(join(folder, name))]),
  )
}

/**
 * KaTeX's stylesheet, loading each of `mathFonts` from `fontUrl(name)`, by
 * default `fonts/<name>` beside the stylesheet. It drops the woff and ttf
 * copies, which no browser that reads woff2 asks for.
 */
export function mathStylesheet(
  fontUrl: (name: string) => string = (name) => `fonts/${name}`,
): string {
  return readFileSync(katexFile('katex.min.css'), 'utf8').replace(
    /src:url\(fonts\/([^)]+\.woff2)\) format\("woff2"\)(?:,url\([^)]*\) format\("[^"]*"\))*/g,
    (_, name: string) => `src:url(${fontUrl(name)}) format("woff2")`,
  )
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
