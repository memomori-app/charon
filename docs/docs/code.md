---
title: Code blocks
description: Highlighted code, tables from CSV and TSV, Mermaid diagrams, GeoJSON maps and examples.
---

## Highlighted code

````example
```ts
const fare = (heads: number) => heads * 1
```
````

Name the language after the backticks to color the code. Every block gets a
copy button. It works by itself on an [Elysium](https://elysium.zerousers.com)
docs site. On your own page, call [`copyButtons`](render.md#copy-buttons).

## Tables from CSV

````example
```csv
river,meaning,length km
Styx,hate,
Acheron,woe,58
Lethe,forgetting,
```
````

A `csv` or `tsv` fence draws a table. The first row becomes the header, and a
column of numbers lines up on the right.
`parseDelimited` from `@memomori-app/charon/delimited` is the parser behind it.

## Diagrams

````example
```mermaid
graph LR
  Shore --> Ferry --> Underworld
  Ferry -.-> Shore
```
````

A `mermaid` fence renders as `<div class="mermaid" data-content="…">`, its
source in base64 UTF-8. To draw it as inline SVG at build time, use the
`diagrams` module, which needs `pele`. An
[Elysium](https://elysium.zerousers.com) docs site draws every diagram for you.

## Maps

````md
```geojson
{
  "type": "Point",
  "coordinates": [
    21.6,
    39.2
  ]
}
```
````

A `geojson` or `gpx` fence renders as
`<div class="geojson-map" data-content="…">`. A map of a GPX track or route shows
its distance, time and climb in the corner, and a route is dashed.

A feature takes its color from `fill`, `stroke` or `marker-color` in its
properties, and its line is dashed when `stroke-style` is `dashed`. A point shows
its `name` or `title` beside it. A click lists the other properties.

To draw the maps in the browser, take them from the page:

```ts
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { embeddedMaps } from '@memomori-app/charon/embedded-maps'
import {
  pageColorScheme,
  tileStyle,
  watchColorScheme,
} from '@memomori-app/charon/map-style'

const maps = embeddedMaps(tileStyle(pageColorScheme()), { workerUrl })
maps.take(article)
watchColorScheme((scheme) => maps.restyle(tileStyle(scheme)))
```

Each map draws once it nears the screen.

- `take` again after a render keeps each map whose source is unchanged. An
  edited map shows and fits its new shape, and keeps its last valid shape
  while the source does not parse.
- `restyle` swaps the style and draws again any map that failed to load.
- `remove` deletes every map.
- `pageColorScheme` reads whether the page shows light or dark, from the
  `color-scheme` on its root or else the system.
- `watchColorScheme` calls back when that changes, so maps follow a theme
  button.
- `tileStyle` points at OpenFreeMap.

For paper, `geojsonPicture` in `geojson-map` draws one map as a PNG and returns
its map credit with it. It returns `null` when the tiles cannot load; draw again
with `PLAIN_STYLE`, which needs no network.

The module needs `maplibre-gl`, the URL of MapLibre's worker, and a bundler
that loads CSS imports. An Elysium docs site leaves maps alone.

## Examples

````md
```example
**Bold** and _italic_.
```
````

An `example` fence shows its source beside its output, as on every page here.
Turn it on with `examples` in [`renderStaticPage`](static-pages.md),
`--examples` on the [CLI](cli.md), or build an Elysium docs site, which always
has it.

## Your own fences

Give any language your own renderer, or turn off a built-in one. See
[Custom fences](fences.md).
