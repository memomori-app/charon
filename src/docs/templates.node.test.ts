import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { CharonError } from '../errors.ts'
import type { DocPage } from './site.ts'
import { PLACEHOLDERS, pageTemplates, type Placeholder } from './templates.ts'

function folder(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'charon-templates-'))
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), body)
  }
  return dir
}

const page = (path: string, template?: string): DocPage => ({
  slug: path.replace(/\.md$/, ''),
  file: path,
  path,
  title: path,
  template,
  frontmatter: {},
  hidden: false,
  draft: false,
  body: '',
})

const values = (title: string): Record<Placeholder, unknown> => ({
  ...(Object.fromEntries(PLACEHOLDERS.map((name) => [name, ''])) as Record<
    Placeholder,
    string
  >),
  title,
  content: `<p>${title}</p>`,
  frontmatter: {},
})

test('a page names a template the folder has, and problems lists every one it lacks and every file that fails to parse', () => {
  const dir = folder({
    '_base.html': '{{.content}}',
    'top.html': '{{.content}}',
    'unused.html': '{{if .title}}',
  })
  const templates = pageTemplates({ dir: '/docs', template: dir })
  const pages = [page('index.md', 'landing'), page('base.md', '_base')]
  expect(() => templates.fill(pages[0]!, values('Top'))).toThrow(
    `index.md: no template landing.html in ${dir}; it has top, unused`,
  )
  expect(() => templates.fill(pages[1]!, values('Base'))).toThrow(
    'base.md: _base.html is shared, so a page cannot pick it',
  )
  expect(templates.fill(page('guide.md'), values('Guide'))).toContain(
    'charon-docs-layout',
  )
  expect(templates.problems(pages)).toEqual([
    `index.md: no template landing.html in ${dir}; it has top, unused`,
    'base.md: _base.html is shared, so a page cannot pick it',
    'template: unused.html:1: unexpected EOF',
  ])
  const file = join(dir, 'top.html')
  expect(() =>
    pageTemplates({ dir: '/docs', template: file }).fill(
      pages[0]!,
      values('Top'),
    ),
  ).toThrow(
    `index.md: template landing needs a template folder, but ${file} is a file`,
  )
  expect(() =>
    pageTemplates({ dir: '/docs' }).fill(pages[0]!, values('Top')),
  ).toThrow(
    'index.md: template landing needs a template folder; add /docs/_templates or set template to a folder',
  )
  expect(() =>
    pageTemplates({ dir: '/docs', template: join(dir, 'none') }).fill(
      page('guide.md'),
      values('Guide'),
    ),
  ).toThrow(`no template file or folder ${join(dir, 'none')}`)
})

test('a template that fails while filling names the page and the template it started from', () => {
  const templates = pageTemplates({
    dir: '/docs',
    template: folder({
      '_base.html': '<x>{{.titel}}</x>',
      'top.html': '{{template "_base.html" .}}',
      'page.html': '{{template "_bsae.html" .}}',
      'hero.html': '{{.frontmatter.tagline}}',
    }),
  })
  expect(() => templates.fill(page('index.md', 'top'), values('Top'))).toThrow(
    'index.md (top.html): template: _base.html:1:5: executing "_base.html" at <.titel>: map has no entry for key "titel"; the template can use {{.lang}},',
  )
  expect(() => templates.fill(page('guide.md'), values('Guide'))).toThrow(
    /^guide\.md \(page\.html\): .* template "_bsae\.html" not defined; it can call "charon-head", "charon-body", "charon", "_base\.html", "page\.html"$/,
  )
  expect(() => templates.fill(page('hero.md', 'hero'), values('Hero'))).toThrow(
    'the page has no tagline in its frontmatter, so write {{with index .frontmatter "tagline"}} where it may be missing',
  )
})

test('a changed or added template is read again', () => {
  const dir = folder({ 'page.html': '<p>{{.title}}</p>' })
  const templates = pageTemplates({ dir: '/docs', template: dir })
  expect(templates.fill(page('index.md'), values('One'))).toBe('<p>One</p>')
  expect(() =>
    templates.fill(page('other.md', 'other'), values('Other')),
  ).toThrow('no template other.html')
  writeFileSync(join(dir, 'page.html'), '<div>{{.title}}</div>')
  writeFileSync(join(dir, 'other.html'), '<b>{{.title}}</b>')
  expect(templates.changed(join(dir, 'page.html'))).toBe(true)
  expect(templates.changed(join(dir, 'other.html'))).toBe(true)
  expect(templates.changed(`${dir}-other/page.html`)).toBe(false)
  expect(templates.fill(page('index.md'), values('One'))).toBe('<div>One</div>')
  expect(templates.fill(page('other.md', 'other'), values('Other'))).toBe(
    '<b>Other</b>',
  )
})

test('a broken shared template fails every page and names its file', () => {
  const templates = pageTemplates({
    dir: '/docs',
    template: folder({ '_parts.html': 'a\n{{if .title}}', 'page.html': '' }),
  })
  const fill = () => templates.fill(page('index.md'), values('Home'))
  expect(fill).toThrow(CharonError)
  expect(fill).toThrow('template: _parts.html:2: unexpected EOF')
})
