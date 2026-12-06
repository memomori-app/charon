---
title: Charon
nav: Overview
template: top
start: docs/install
description: Render Markdown as HTML in Node, a worker or the browser.
---

Charon renders Markdown as an HTML string in Node, a worker or the browser. It
needs no DOM.

## Render a string

```ts
import { renderToHtml } from '@memomori-app/charon'

const html = await renderToHtml('# Hello\n\nSome **bold** text.')
```

Import `@memomori-app/charon/styles.css` and wrap the HTML in `<article class="charon">`
to style it. See [Render in your app](docs/render.md).

## Build a docs site

[Elysium](https://elysium.memomori.app) turns a folder of Markdown into a docs
site, with every page rendered by Charon. It built this site:

```sh
npx @memomori-app/elysium build docs -o site
```

Charon 1 built docs sites itself; see [Elysium's install page](https://elysium.memomori.app/docs/install#from-charon-1)
to move to it.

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
notes app, and every page of MemoMori's docs, through Elysium.

It fills page templates and highlights `go-template` code with
[Obol](https://obol.memomori.app), Go's `text/template` for Node.js, which
also came out of MemoMori.

## License

MIT.
