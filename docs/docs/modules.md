---
title: Modules
description: Every import path in the package and what it holds.
---

`@memomori-app/charon` holds `renderToHtml`, `createRenderer`, `createMarkdown`,
`defaultFences`, `renderStaticPage`, `extractToc`, `slugify`,
`frontmatterFields` and `CharonError`. Import everything else by its own path, such as
`@memomori-app/charon/assets`.

## Rendering

| Path                | Holds                                                             |
| ------------------- | ----------------------------------------------------------------- |
| `parser`            | `renderToHtml`, `createRenderer`, `createSyntax`                  |
| `render-code`       | code fences: highlighting, tables, placeholders                   |
| `syntax`            | class names, attributes and patterns of the output                |
| `base64`            | encode and decode a placeholder's `data-content`                  |
| `frontmatter`       | find, read and strip YAML frontmatter                             |
| `toc`               | heading outline, sections and slugs                               |
| `subpath`           | the lines a `#heading` or `#^block` names                         |
| `tags`              | tag rules, the tag plugin and `noteTags`                          |
| `wiki-target`       | parse `path#heading^block\|label` targets                         |
| `callouts`          | the callout plugin                                                |
| `containers`        | the plugin for `:::` blocks, and the built-in ones                |
| `container-options` | `findUnknownOptions`, for the options a `:::` block does not take |
| `source-scan`       | the text outside code and math                                    |
| `delimited`         | the CSV and TSV parser                                            |
| `geojson`           | the GeoJSON parser                                                |
| `map-source`        | `parseMap`, which reads GeoJSON or GPX; GPX needs a `DOMParser`   |
| `model-source`      | tells 3D model files apart and refuses harmful ones               |
| `errors`            | `CharonError`                                                     |

## Static pages

| Path            | Holds                                              |
| --------------- | -------------------------------------------------- |
| `static-page`   | `renderStaticPage`, which chains the modules below |
| `heading-links` | anchor links on headings, and the list of them     |
| `examples`      | `example` fences shown as source beside output     |
| `assets`        | fill embeds and images from a folder of files      |
| `diagrams`      | draw `.mermaid` blocks as inline SVG with pele     |
| `links`         | resolve `.md` links and wikilinks to routes        |
| `ids`           | ids no two notes on a page share                   |
| `contents`      | the "On this page" list that goes after the h1     |

## Browser

| Path              | Holds                                                           |
| ----------------- | --------------------------------------------------------------- |
| `geojson-map`     | draw a MapLibre map of parsed GeoJSON                           |
| `embedded-maps`   | turn each `.geojson-map` block in a page into a map             |
| `map-style`       | the base style for maps, and whether the page is dark           |
| `copy-buttons`    | make the copy button on each code block work                    |
| `layout-controls` | make tabs and sliders work, and open the part around an element |

`geojson-map` imports MapLibre's CSS, so it needs a bundler that loads CSS
imports. Pass it MapLibre's worker URL as `workerUrl`; in Vite, import
`maplibre-gl/dist/maplibre-gl-worker.mjs?url`.

## Tools

| Path   | Holds                                                                                  |
| ------ | -------------------------------------------------------------------------------------- |
| `html` | find, change and replace elements in rendered HTML, and `escapeHtml`                   |
| `node` | `inlineStylesheet`, `assetFolder`, `mathStylesheet` and `mathFonts`, for tools in Node |

[Elysium](https://elysium.zerousers.com) builds docs sites from these modules.

## Stylesheets

| Path                | Holds                                                  |
| ------------------- | ------------------------------------------------------ |
| `styles.css`        | `reset.css`, `typography.css` and `charon.css`         |
| `reset.css`         | a reset scoped to `.charon`                            |
| `typography.css`    | spacing, sizes and base colors                         |
| `charon.css`        | tokens, code, callouts, layouts, tags, links and KaTeX |
| `heading-links.css` | heading anchors                                        |
| `contents.css`      | the "On this page" list                                |
| `examples.css`      | source beside output                                   |
| `assets.css`        | embedded notes and images                              |
