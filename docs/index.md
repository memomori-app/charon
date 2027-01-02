---
title: Charon
nav: Overview
description: The Markdown renderer behind MemoMori.
---

Charon renders Markdown as an HTML string in Node, a worker or the browser. It
needs no DOM.

## Install

```sh
npm install @memomori-app/charon
```

See [Install](docs/install.md) for the optional packages some modules need.

## Render a string

```ts
import { renderToHtml } from '@memomori-app/charon'

const html = await renderToHtml('# Hello\n\nSome **bold** text.')
```

To style it, import `@memomori-app/charon/styles.css` and wrap the HTML in
`<article class="charon">`. See [Render in your app](docs/render.md).

## Build a docs site

[Elysium](https://elysium.zerousers.com) turns a folder of Markdown into a docs
site, with every page rendered by Charon. It built this site:

```sh
npx @memomori-app/elysium build docs -o site
```

## What it reads

CommonMark and GFM, plus:

- footnotes, definition lists and abbreviations
- `^sup^`, `~sub~`, `==mark==`, `++ins++`, `:emoji:` and `{.attrs}`
- math with `$inline$`, `$$block$$`, `\(inline\)`, `\[block\]` and ` ```math `, drawn by KaTeX
- callouts such as `> [!NOTE]`
- `[[wikilinks]]`, `![[embeds]]`, `^block-ids` and `#tags`
- `%%comments%%`
- `:::` containers, such as columns, tabs and steps
- highlighted code, CSV and TSV tables, Mermaid diagrams, and GeoJSON and GPX maps

[Markdown syntax](docs/syntax.md) shows each one with its output.

## Related projects

Charon renders every note in [MemoMori](https://memomori.app), a
Markdown-based digital garden, and every page of MemoMori's docs, through Elysium.

Charon fills page templates and highlights `go-template` code with
[Obol](https://obol.zerousers.com), Go's `text/template` for Node.js. Obol also
came out of MemoMori.

## License

MIT.
