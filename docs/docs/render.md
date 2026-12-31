---
title: Render in your app
nav: Render
description: Turn Markdown into HTML with renderToHtml, style it, and fill the placeholders it leaves.
---

```ts
import { renderToHtml } from '@memomori-app/charon'

const html = await renderToHtml(source)
```

`renderToHtml` returns an HTML string. It runs in Node, a worker or the
browser, and needs no DOM. It drops frontmatter and `%%comments%%`.

## Show it

Wrap the HTML in an element with the `charon` class, and import the styles:

```html
<article class="charon">…</article>
```

```css
@import '@memomori-app/charon/styles.css';
```

> [!WARNING]
> The parser keeps raw HTML. Sanitize the output before you show text from
> users:
>
> ```ts
> import DOMPurify from 'dompurify'
>
> article.innerHTML = DOMPurify.sanitize(await renderToHtml(source))
> ```

See [Styles](styles.md) for dark mode and colors.

## Fill the placeholders

The parser knows nothing about your files, so it leaves these for you:

| Output                           | Meaning                                             |
| -------------------------------- | --------------------------------------------------- |
| `a.wiki-link[data-link-id]`      | a `[[link]]`; the raw target sits in `data-link-id` |
| `.embed-container[data-file-id]` | an `![[embed]]`                                     |
| `img[data-blob-path]`            | an image with a relative path, with `src` removed   |
| `.block-anchor[data-block-id]`   | a `^block-id`                                       |
| `.mermaid[data-content]`         | a `mermaid` fence, base64 UTF-8                     |
| `.geojson-map[data-content]`     | a `geojson` fence, base64 UTF-8                     |

Decode `data-content` with `utf8FromBase64` from
`@memomori-app/charon/base64`.

Add `wiki-link-broken` or `wiki-link-ambiguous` to a link your app fails to
resolve. [Links, embeds and tags](notes.md) shows each syntax.

To fill them all at build time instead, with no app, use
[`renderStaticPage`](static-pages.md).

## Copy buttons

Each code block carries a copy button. Make it copy with one call on the
element that holds the HTML:

```ts
import { copyButtons } from '@memomori-app/charon/copy-buttons'

const stop = copyButtons(article)
```

It listens on `article`, so blocks you render into it later work too. While
the check shows, the button has `data-copied`, which `charon.css` styles. Pass
`{ copiedLabel, duration }` to change the label it reads out and how long the
check stays, and `onError` to hear when the browser refuses to copy. Call
`stop()` to remove the listener.

A `button` with a `data-copy` attribute inside `article` copies that text
instead.

## Scroll sync

```ts
const html = await renderToHtml(source, { sourceLines: true })
```

`sourceLines` adds `data-source-line-start` and `data-source-line-end` to
each block. Lines count from 0 and include the frontmatter, so a preview can
follow an editor.

## Headings

```ts
import { extractToc, slugify } from '@memomori-app/charon'

extractToc('## Fares\n\n## Hours')
slugify('Set up')
```

`extractToc` lists a note's headings with their level, text, line and the id
the renderer gives them. It reads the note with the renderer's own parser, so
each entry is a heading the page shows. A heading inside a quote, list or
callout gets an id but starts no section, so the list leaves it out.

The text of an entry is what a reader sees: ``## Use `npm` `` reads as `Use npm`,
math as its LaTeX and an image as its alt text.

`slugify` turns text into an id, the way headings get theirs.

`findSection(source, ['Setup', 'Step'])` gives the lines of the section a
`[[note#Setup#Step]]` link names, from its heading to the line before the next
heading of its level or above. It matches headings by their text, in any case.

## Plugins and tokens

`renderToHtml` shares one markdown-it instance. To add a plugin or read
tokens, make your own. `createSyntax` makes one at once, without KaTeX to draw
math; `createMarkdown` waits to load KaTeX:

```ts
import { createMarkdown } from '@memomori-app/charon'

const md = await createMarkdown()
md.use(myPlugin)
const tokens = md.parse(source, {})
```

`createMarkdown` returns a new instance each time, so your changes stay yours.
Either reads wikilinks, embeds, block ids and comments as `renderToHtml` does.
Strip frontmatter first with `stripFrontmatter` from
`@memomori-app/charon/frontmatter`.

## Errors

Charon throws `CharonError` for a mistake in your input or setup, such as a
missing optional package or an embed that climbs out of its folder with `..`.
