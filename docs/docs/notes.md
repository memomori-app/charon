---
title: Links, embeds and tags
nav: Links and embeds
description: Wikilinks, embeds, block ids, tags and frontmatter, and the placeholders Charon leaves for your app to fill.
---

Charon knows nothing about your files. When a note links to or embeds another
file, the parser writes a placeholder, and your app fills it in. A docs site
built with [Elysium](https://elysium.zerousers.com/docs/pages) fills them at
build time.

## Wikilinks

```example
See [[Ferry]], [[Ferry|the boat]] or [[Ferry#Fares]].
```

| Write                 | Links to                                 |
| --------------------- | ---------------------------------------- |
| `[[Ferry]]`           | the note `Ferry.md`; notes need no `.md` |
| `[[river/Ferry]]`     | a note in a folder                       |
| `[[Ferry\|the boat]]` | the same note, shown as "the boat"       |
| `[[Ferry#Fares]]`     | a heading in that note                   |
| `[[Ferry#^dock]]`     | a block marked `^dock`                   |
| `[[#Fares]]`          | a heading in this note                   |
| `[[map.png]]`         | a file of another type, by its full name |

Each one renders as `<a class="wiki-link" data-link-id="Ferry#Fares">`. Your
app:

- reads the target from `data-link-id` and sets `href`
- adds `wiki-link-broken` when it finds no file, or `wiki-link-ambiguous` when
  it finds two; the theme styles both

`parseWikiTarget` from `@memomori-app/charon/wiki-target` splits a target into
its path, heading or block, and label.

## Embeds

```example
![[boat.svg|120]]

![[fare#Fares]]
```

An embed puts another file inside the note. On a line of its own it renders as
`<div class="embed-container" data-file-id="…">`; inside a sentence, as a
`span`. Your app decides what each file type shows.

`fillEmbeds` from `@memomori-app/charon/assets` fills images and notes from a
folder, as above:

| Write              | Shows                                                                  |
| ------------------ | ---------------------------------------------------------------------- |
| `![[boat.svg]]`    | an image; add `\|300` for a width, or `\|300x200` for a box it fits in |
| `![[fare]]`        | a whole note                                                           |
| `![[fare#Fares]]`  | one heading of a note and what sits under it                           |
| `![[fare#^adult]]` | the block marked `^adult`                                              |

It reports any other file type as broken. See [Static pages](static-pages.md).

## Images with a path

`![Map](map.png)` renders as `<img data-blob-path="map.png">` with no `src`,
since only your app knows where `map.png` lives. Images with a full URL keep
their `src`.

## Block ids

```example
The ferry leaves at dusk. ^dusk

| Stop  | Time  |
| ----- | ----- |
| Dock  | 18:00 |

^times
```

End a paragraph with ` ^id`, or put `^id` on its own line under a table, list
or quote, to mark that block. It renders as
`<span class="block-anchor" data-block-id="dusk" id="^dusk">`, so a link to
`#^dusk` has a target. On a list item the id covers the items under it too.

## Tags

```example
Pack for #travel, and book the #travel/river crossing.
```

A tag renders as `<a class="tag" data-tag="travel">`.

- Use letters, digits, `-` and `_`. A tag needs one character that is not a
  digit, so `#1` stays text.
- `/` nests tags: `#travel/river` sits under `#travel`.
- The `#` must start a word, so `issue#12` is not a tag. Write `\#word` for a
  plain `#word`.

`noteTags(source)` from `@memomori-app/charon/tags` lists every tag in a note,
from its text and from `tags` or `tag` in its frontmatter.

## Frontmatter

```md
---
title: Ferry
tags: [travel, river]
---
```

YAML between `---` lines at the top of a note is its frontmatter. The output
leaves it out. `frontmatterFields(source)` returns its fields as an object;
`findFrontmatter` from `@memomori-app/charon/frontmatter` returns the raw
YAML and the line it ends on.
