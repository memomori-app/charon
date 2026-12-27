---
title: Static pages
description: Fill links, embeds, images and diagrams at build time with renderStaticPage, or chain its modules yourself.
---

A page with no app behind it, such as a docs site or a blog, fills Charon's
placeholders at build time. `renderStaticPage` does it in one call:

```ts
import { renderStaticPage } from '@memomori-app/charon'

const { html, searchHtml, headings, broken } = await renderStaticPage(source, {
  headings: true,
  examples: true,
  diagrams: { fontFamily: 'Inter' },
  assets: folder,
  links: { file: (path) => routes[path] },
})
```

Each option turns on one module, with `true` for its defaults or an object of
its settings:

| Option     | Value                                | Does                                              |
| ---------- | ------------------------------------ | ------------------------------------------------- |
| `headings` | `true` or `{ levels, anchorLabel }`  | anchor links; `levels` defaults to `[2, 3]`       |
| `examples` | `true`                               | `example` fences as source beside output          |
| `diagrams` | `true` or `{ fontFamily, idPrefix }` | `mermaid` fences as inline SVG                    |
| `assets`   | an `AssetFolder`                     | fill `![[embeds]]` and images under its URL       |
| `images`   | `(path) => src \| undefined`         | resolve every image yourself, instead of `assets` |
| `links`    | `{ file, wiki, heading }`            | turn `.md` links and wikilinks into routes        |
| `renderer` | a [custom renderer](fences.md)       | render with your own fences                       |
| `lead`     | `({ h1, headings }) => html`         | HTML after the page's own h1, or first            |
| `ids`      | an `idScope()`                       | share ids with a page you render this one into    |

With no options it returns what `renderToHtml` does.

## What it returns

- `html` is the page.
- `searchHtml` is `html` with each example showing only its output, for a
  search index.
- `headings` lists the page's own headings, with or without anchors, as
  `{ level, id, text, html }`: `text` is plain, as `extractToc` gives it, and
  `html` the same text escaped. `levels` picks which.
- `h1` is the plain text of the page's own first h1.
- `broken` lists every link, embed and image that did not resolve, and every
  section embed whose heading the note lacks.

A missing file never throws. `broken` holds entries such as `link guide.md`,
`![[Trip plan]]` or `image shot.png`, so you can report them all at once.

Two mistakes do throw a `CharonError`:

- a path that climbs out of its folder with `..`
- a note that embeds itself

Links inside an example stay as written, since they show syntax.

## Asset folders

An `AssetFolder` is a URL plus two functions, so the module needs no file
system:

```ts
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const folder = {
  url: '/_assets',
  has: (name) => existsSync(join('public/_assets', name)),
  read: (name) =>
    existsSync(join('public/_assets', name))
      ? readFileSync(join('public/_assets', name), 'utf8')
      : undefined,
}
```

`![[boat.svg]]` becomes an image at `/_assets/boat.svg`, and `![[fare]]` reads
`fare.md` and renders it in place. An embedded note fills its own embeds, and
its relative images resolve beside it in the folder.

`has` and `read` can also return promises, so a folder can live in a database
or behind a URL. `images` can too.

## Links

- `links.file` gets the path of every `[text](page.md)` link and returns its
  route. A link inside an embedded note also gets that note's path in the
  asset folder, such as `trips/Kyoto.md`, since it is written relative to it.
- `links.wiki` gets the name in every `[[wikilink]]` and returns its route.
- Return `undefined` for a page that does not exist. The link goes to
  `broken`, and a wikilink gets `wiki-link-broken`.
- `links.heading` gets the name and heading in a `[[Ferry#Fares]]` wikilink
  and returns that heading's id on the page. Give it when ids can differ from
  the heading text, as with `## Fares {#prices}`.
- Without `links.heading`, or when it returns `undefined`, the fragment is the
  heading's slug: `#fares`.
- Match `heading` against the `text` of `extractToc`, in any case: it is the
  text `[[#Fares]]` finds on the page.
- `[[#Fares]]` on the same page finds the heading's id on its own.
- A `.md` link keeps its `#fragment` as written.

## Chain the modules yourself

To change the order or add a step, use the modules directly:

```ts
import { fillEmbeds, fillImages } from '@memomori-app/charon/assets'
import { diagramDrawer } from '@memomori-app/charon/diagrams'
import {
  exampleFrame,
  exampleSource,
  exampleSlots,
  insertExamples,
} from '@memomori-app/charon/examples'
import { linkHeadings } from '@memomori-app/charon/heading-links'
import { renderToHtml } from '@memomori-app/charon/parser'

const draw = diagramDrawer({ fontFamily: 'Inter' })
const fill = async (html) => {
  const embedded = await fillEmbeds(html, folder)
  const images = await fillImages(embedded.html, folder)
  return draw(images.html)
}

const slots = exampleSlots()
const { html, headings } = linkHeadings(
  await renderToHtml(source, { examples: slots }),
)
const parts = await Promise.all(
  slots.examples.map(async (example) =>
    exampleFrame(
      await renderToHtml(exampleSource(example)),
      await fill(await renderToHtml(example)),
    ),
  ),
)
const page = insertExamples(await fill(html), slots, (i) => parts[i])
```

- `linkHeadings(html, { levels, anchorLabel })` adds a `#` link to each heading
  at those levels and returns them.
- `renderToHtml` with `examples: exampleSlots()` leaves a slot for each `example`
  fence and collects its text. `insertExamples` fills each slot with what you
  return:
  `exampleFrame(source, output)`, or the output alone for a search index.
- `fillEmbeds` and `fillImages` resolve to `{ html, broken }`. `fillImages` wants
  every image under the folder's URL; pass your own resolver to
  `fillImagesWith` for anything else.
- `diagramDrawer` returns a function that turns each `.mermaid` block into SVG.
  One drawer numbers ids across all its calls, so use one per page.
- `idScope()` from `@memomori-app/charon/ids` keeps the ids of one page apart.
  Pass the same `{ ids }` to each `renderToHtml` and to `fillEmbeds`.
- `resolveLinks(html, { file, wiki, heading })` from
  `@memomori-app/charon/links` does what the `links` option does.

## Styles

Each module has its own stylesheet, outside `styles.css`:

```css
@import '@memomori-app/charon/heading-links.css';
@import '@memomori-app/charon/examples.css';
@import '@memomori-app/charon/assets.css';
```
