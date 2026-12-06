import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { main } from './cli.ts'

async function run(argv: string[], stdin = '', stdinIsTerminal = false) {
  let stdout = ''
  let stderr = ''
  const code = await main(argv, {
    stdin: async () => stdin,
    stdinIsTerminal,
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
  const out = join(dir, 'new', 'folder', 'out.html')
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
  expect((await run(['--contents-label', 'x'], post)).stdout).toContain(
    '<p class="charon-docs-label">x</p>',
  )
})

test('a page shows a frontmatter title with no h1, in the language and with the description it gives', async () => {
  const post =
    '---\ntitle: 富士 & 旅\nlang: ja\ndescription: A "trip" note\n---\nIntro\n\n## A\n\n## B\n\n## C'
  const { stdout } = await run(['--page', '--contents'], post)
  expect(stdout).toContain('<html lang="ja">')
  expect(stdout).toContain('<title>富士 &amp; 旅</title>')
  expect(stdout).toContain(
    '<meta name="description" content="A &quot;trip&quot; note">',
  )
  expect(stdout).toMatch(
    /<article class="charon"><h1>富士 &amp; 旅<\/h1>\n<nav aria-label="On this page"/,
  )

  expect((await run(['--page', '--lang', 'en-GB'], post)).stdout).toContain(
    '<html lang="en-GB">',
  )
  expect((await run([], post)).stdout).not.toContain('<h1')
  const titled = await run(['--page', '--title', 'Given'], '# Own\n\nText')
  expect(titled.stdout).toContain('<title>Given</title>')
  expect(titled.stdout).toContain('<h1 id="own">Own</h1>')
  expect(titled.stdout).not.toContain('<h1>Given</h1>')
  expect((await run(['--page'], 'Text')).stdout).toContain('<html lang="en">')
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
  for (const flag of ['--title', '--lang'])
    expect((await run([flag, 'x'])).stderr).toBe(
      `charon: ${flag} needs --page\n`,
    )
  const waiting = await run(['--page'], '', true)
  expect(waiting.code).toBe(2)
  expect(waiting.stderr).toContain('give a file, or pipe Markdown in')
  expect(await run(['gone.md'])).toMatchObject({
    code: 1,
    stderr: 'charon: no file gone.md\n',
  })
  const dir = mkdtempSync(join(tmpdir(), 'charon-'))
  expect((await run([dir])).stderr).toContain(`charon: ${dir} is a folder`)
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
    'base must start with /',
  )
  expect(
    (await run(['build', dir, '--config', join(dir, 'no.json')])).stderr,
  ).toContain('no config')
})

test('build reads the template folder from charon.json beside it, and a --template file overrides it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'charon-'))
  mkdirSync(join(dir, 'docs'))
  mkdirSync(join(dir, 'templates'))
  writeFileSync(join(dir, 'docs/index.md'), '---\ntemplate: top\n---\n# Top')
  writeFileSync(join(dir, 'docs/charon.json'), '{ "template": "../templates" }')
  writeFileSync(join(dir, 'templates/top.html'), '<h1>{{.title}}</h1>')
  const out = join(dir, 'site')
  expect(await run(['build', join(dir, 'docs'), '-o', out])).toMatchObject({
    code: 0,
  })
  expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('<h1>Top</h1>')
  writeFileSync(join(dir, 'docs/index.md'), '# Top')
  writeFileSync(join(dir, 'one.html'), '<p>{{.title}}</p>')
  expect(
    await run([
      'build',
      join(dir, 'docs'),
      '-o',
      out,
      '--template',
      join(dir, 'one.html'),
    ]),
  ).toMatchObject({ code: 0 })
  expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('<p>Top</p>')
})

test('a page with frontmatter that does not parse fails and says so', async () => {
  const { code, stderr } = await run(['--page'], '---\ntitle: [\n---\n# Hi')
  expect(code).toBe(1)
  expect(stderr).toContain('bad frontmatter:')
})
