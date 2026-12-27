---
title: Convert one file
nav: CLI
description: Turn one Markdown file into HTML, or a whole page, from the command line.
---

```sh
charon notes.md -o notes.html
cat notes.md | charon --page > notes.html
```

`charon` reads a file, or stdin when you give none. It writes HTML to stdout,
or to `-o`, and makes the folder if needed. With no file and nothing piped in,
it shows its usage instead of waiting.

To build a whole site from a folder, use
[Elysium](https://elysium.zerousers.com).

## Flags

| Flag                                    | Does                                                                                    |
| --------------------------------------- | --------------------------------------------------------------------------------------- |
| `-o, --out <file>`                      | writes to a file instead of stdout                                                      |
| `--page`                                | wraps the HTML in a page with Charon's CSS inlined                                      |
| `--title <text>`                        | the page title; defaults to the frontmatter `title`, the first `h1`, then the file name |
| `--lang <code>`                         | the page language; defaults to the frontmatter `lang`, then `en`                        |
| `--headings`                            | anchor links on `h2` and `h3`                                                           |
| `--contents`, `--contents-label <text>` | an "On this page" list of the `h2`s and `h3`s, under the label given                    |
| `--examples`                            | `example` fences as source beside output                                                |
| `--diagrams`, `--diagram-font <font>`   | `mermaid` fences as inline SVG                                                          |
| `--assets <dir>`, `--assets-url <url>`  | embeds and images from a folder, at a URL that defaults to the folder as given          |

- `--title` and `--lang` need `--page`.
- `--assets-url` needs `--assets`.
- `--contents-label` turns on `--contents`, and `--diagram-font` turns on
  `--diagrams`.

## Pages

`--page` reads a post's frontmatter:

```md
---
title: A week in Hakone
lang: ja
description: Ferries, ropeways and where to stay.
---
```

- `title` names the page, and heads it when the post has no `h1` of its own.
- `lang` sets the page language.
- `description` becomes its `<meta name="description">`.

A page with math carries KaTeX's stylesheet and fonts inline, about 400 KB, so
it loads nothing from elsewhere.

## Contents

`--contents` puts an "On this page" list after the first `h1`, or at the top
when there is none. It lists the `h2`s, with their `h3`s under them. A page
with fewer than three `h2`s gets no list, so a short post stays as it is.

`--contents-label` names the list in another language:

```sh
charon post.md --page --headings --contents --contents-label 目次 -o post.html
```

With `--page`, Charon inlines the list's styles. Without it, add
`contents.css` to your own page.

## Images

An image path resolves against the Markdown file's folder and stays as
written, so the HTML works beside the Markdown. A path starting with `/` stays
as is.

With `--assets`, `![[embeds]]` come from that folder, and so do images under
`--assets-url`:

```sh
charon post/index.md --page --assets shared --assets-url /shared -o out/post.html
```

## Exit codes

| Code | Means                                                                  |
| ---- | ---------------------------------------------------------------------- |
| 0    | done                                                                   |
| 1    | rendering failed; it lists every missing link, embed and image at once |
| 2    | a bad flag, or no file and nothing piped in                            |
