import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { main } from './cli.ts'

async function run(argv: string[], stdin = '') {
  let stdout = ''
  let stderr = ''
  const code = await main(argv, {
    stdin: async () => stdin,
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
  })
  return { code, stdout, stderr }
}

test('the cli renders stdin, or a file into another file', async () => {
  expect(await run([], '**Bold**')).toEqual({
    code: 0,
    stdout: '<p><strong>Bold</strong></p>\n',
    stderr: '',
  })

  const dir = mkdtempSync(join(tmpdir(), 'charon-'))
  writeFileSync(join(dir, 'in.md'), '# Hi')
  const out = join(dir, 'out.html')
  expect((await run([join(dir, 'in.md'), '--out', out])).code).toBe(0)
  expect(readFileSync(out, 'utf8')).toContain('<h1')
})

test('a page inlines the styles it needs and is titled by its frontmatter or first heading', async () => {
  const plain = await run(['--page'], '# Notes & more\n\nText')
  expect(plain.stdout).toMatch(/^<!doctype html>/)
  expect(plain.stdout).toContain('<title>Notes &amp; more</title>')
  expect(plain.stdout).toContain('--charon-body')
  expect(plain.stdout).not.toContain('@import')
  expect(plain.stdout).not.toContain('katex.min.css')
  expect(plain.stdout).not.toContain('charon-anchor')

  expect(
    (await run(['--page'], '---\ntitle: From YAML\n---\n# Heading')).stdout,
  ).toContain('<title>From YAML</title>')

  const full = await run(
    ['--page', '--headings', '--title', 'Mine'],
    '## A\n\n$x$',
  )
  expect(full.stdout).toContain('<title>Mine</title>')
  expect(full.stdout).toContain('.charon-heading .charon-anchor')
  expect(full.stdout).toContain('katex.min.css')
})

test('contents list the sections after the h1, once a page has three', async () => {
  const post =
    '# Trip\n\nIntro\n\n## Fares & hours\n\n### Night\n\n## Route\n\n## Tips'
  const { stdout } = await run(['--contents'], post)
  expect(stdout).toMatch(
    /<\/h1>\n<nav aria-label="On this page" class="[^"]*charon-docs-contents-inline[^"]*">.*<\/nav>\n<p>Intro/,
  )
  expect(stdout).toContain('<a href="#fares-hours">Fares &amp; hours</a>')
  expect(stdout).toContain('<a href="#night">Night</a>')

  const anchored = await run(['--contents', '--headings'], post)
  expect(anchored.stdout).toContain('<a href="#route">Route</a>')

  const page = await run(
    ['--page', '--contents', '--contents-label', '目次'],
    post,
  )
  expect(page.stdout).toContain('<p class="charon-docs-label">目次</p>')
  expect(page.stdout).toContain('.charon-docs-contents-inline {')

  expect((await run(['--contents'], '## A\n\n## B')).stdout).not.toContain(
    '<nav',
  )
  expect((await run(['--contents'], '## A\n\n## B\n\n## C')).stdout).toMatch(
    /^<nav/,
  )
  expect((await run(['--contents-label', 'x'])).stderr).toContain(
    '--contents-label needs --contents',
  )
})

test('assets resolve against the url as given, so a page beside its images works', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'charon-'))
  mkdirSync(join(dir, 'img'))
  writeFileSync(join(dir, 'img', 'fuji.webp'), '')
  const { stdout } = await run(
    ['--assets', join(dir, 'img'), '--assets-url', 'img'],
    '![Fuji](img/fuji.webp)',
  )
  expect(stdout).toContain('<img alt="Fuji" src="img/fuji.webp">')
})

test('an image path resolves against the Markdown file, so the page works beside it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'charon-'))
  mkdirSync(join(dir, 'img'))
  writeFileSync(join(dir, 'img', 'a.png'), '')
  writeFileSync(join(dir, 'note.md'), '![A](img/a.png) ![B](/site/b.png)')
  const { stdout, code } = await run([join(dir, 'note.md')])
  expect(code).toBe(0)
  expect(stdout).toContain('<img alt="A" src="img/a.png">')
  expect(stdout).toContain('<img alt="B" src="/site/b.png">')
})

test('a bad flag or a missing file fails with a message', async () => {
  expect(await run(['--nope'])).toMatchObject({ code: 2 })
  expect((await run(['--assets-url', 'x'])).stderr).toContain(
    '--assets-url needs --assets',
  )
  const missing = await run(['gone.md'])
  expect(missing.code).toBe(1)
  expect(missing.stderr).toContain('charon: ENOENT')
  const images = await run([], '![](gone.png) ![](lost.png)')
  expect(images.code).toBe(1)
  expect(images.stderr).toBe(
    'charon: broken image gone.png\nbroken image lost.png\n',
  )
})

test('build needs one folder, a base that starts with a slash, and an existing config', async () => {
  expect(await run(['build'])).toMatchObject({ code: 2 })
  expect((await run(['build', '--help'])).stdout).toContain(
    'Usage: charon build',
  )
  const dir = mkdtempSync(join(tmpdir(), 'charon-'))
  writeFileSync(join(dir, 'index.md'), '# Home')
  expect((await run(['build', dir, '--base', 'docs'])).stderr).toContain(
    '--base must start with /',
  )
  expect(
    (await run(['build', dir, '--config', join(dir, 'no.json')])).stderr,
  ).toContain('no config')
})
