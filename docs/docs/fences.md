---
title: Custom fences
description: Render a code fence of your own language as your own HTML, or turn off a built-in one.
---

A fence renderer turns the code fence of one language into your own HTML. Give
it to `createRenderer`, then render through the result instead of
`renderToHtml`:

```ts
import { createRenderer } from '@memomori-app/charon'
import { base64FromUtf8 } from '@memomori-app/charon/base64'

const renderer = createRenderer({
  fences: {
    chart: (block, { highlight }) =>
      `<div class="chart" data-spec="${base64FromUtf8(block.value)}">${highlight(block)}</div>`,
    mermaid: null,
  },
})

const html = await renderer.render(source)
```

## The renderer

A renderer takes the block and a set of tools, and returns HTML:

- `block.value` is the code, `block.lang` the language, and `block.meta` the
  words after it, such as `sort=-price` in ` ```query sort=-price `.
- `highlight(block)` renders the block as Charon's highlighted code, for a
  fallback inside your placeholder.
- Return `undefined` to hand the block back to the default rendering.
- Return `''` to drop the block.

Encode the code with `base64FromUtf8`, not `btoa`, which throws on text
outside Latin-1. `utf8FromBase64` reads it back in the browser.

## Built-in fences

`null` turns off a built-in fence, so it renders as plain highlighted code:

| Fence     | Renders as                       |
| --------- | -------------------------------- |
| `mermaid` | a `.mermaid` diagram placeholder |
| `geojson` | a `.geojson-map` map placeholder |
| `gpx`     | a `.geojson-map` map placeholder |
| `csv`     | a table                          |
| `tsv`     | a table                          |
| `math`    | display math, drawn by KaTeX     |

`defaultFences` holds the first five, to wrap or reuse one. A `math` renderer
of your own replaces KaTeX for that fence.

To turn off math altogether, pass `math: false` beside `fences`. `$` then stays
text, and Charon never loads KaTeX. `createMarkdown` and `createSyntax` take it
too.

## Pass it on

Each renderer builds its own markdown-it instance, so its fences never reach
`renderToHtml`. `renderer.markdown()` returns that instance.

Hand the renderer to every step that renders Markdown, so examples and embedded
notes use your fences too:

```ts
await renderStaticPage(source, { renderer, examples: true })
await fillEmbeds(html, folder, { renderer })
```

An [Elysium](https://elysium.zerousers.com) docs site built with
[Vite](https://elysium.zerousers.com/docs/vite) takes `fences` directly. The
`elysium build` CLI has no way to load code, so it uses the built-in fences.
