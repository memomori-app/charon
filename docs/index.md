---
title: Charon
nav: Overview
template: top
start: docs/install
description: Render Markdown as HTML, and turn a folder of Markdown into a docs site.
---

Charon renders Markdown as an HTML string in Node, a worker or the browser. It
needs no DOM. It also builds docs sites from a folder of Markdown: this site is
one.

## Render a string

```ts
import { renderToHtml } from '@memomori-app/charon'

const html = await renderToHtml('# Hello\n\nSome **bold** text.')
```

Import `@memomori-app/charon/styles.css` and wrap the HTML in `<article class="charon">`
to style it. See [Render in your app](docs/render.md).

## Build a docs site

```sh
charon build docs -o site
```

Every `.md` file under `docs/` becomes a page with a sidebar, search, anchor
links and a Markdown copy. See [Build a docs site](docs/sites/index.md).

## What it reads

CommonMark and GFM, plus:

- footnotes, definition lists, abbreviations, `^sup^`, `~sub~`, `==mark==`, `++ins++`, `:emoji:` and `{.attrs}`
- math with `$inline$` and `$$block$$`, drawn by KaTeX
- callouts such as `> [!NOTE]`
- `[[wikilinks]]`, `![[embeds]]`, `^block-ids` and `#tags`
- `%%comments%%`
- highlighted code, CSV and TSV tables, and Mermaid diagrams

[Markdown syntax](docs/syntax.md) shows each one with its output.

## Related projects

Charon renders every note in [MemoMori](https://memomori.app), a Markdown
notes app, and builds MemoMori's docs.

It fills page templates and highlights `go-template` code with
[Obol](https://obol.memomori.app), Go's `text/template` for Node.js, which
also came out of MemoMori.

## License

MIT.
