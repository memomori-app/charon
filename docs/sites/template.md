---
title: Template
description: The placeholders a page template can use, how to lay them out, and how a page picks its own.
---

The template is the HTML shell around each page. Pass your own with
`--template`, `"template"` in `charon.json`, or the Vite plugin's `template`.
To give some pages a different shell, pass a [templates folder](#a-template-per-page)
instead.

The template is a [Go template](https://pkg.go.dev/text/template). A
placeholder is a field, written with a leading dot: `{{.title}}`. Charon never
reads text in the page as template code. A placeholder Charon does not know fails the build, so a typo
never reaches readers.

## Placeholders

| Placeholder           | Value                                                                            |
| --------------------- | -------------------------------------------------------------------------------- |
| `{{.lang}}`           | `lang`, such as `en`                                                             |
| `{{.title}}`          | the page title, escaped                                                          |
| `{{.documentTitle}}`  | `Install — Acme` for the `<title>`, or the title alone when it is the site name  |
| `{{.description}}`    | the page description, escaped, or empty                                          |
| `{{.name}}`           | the site name, escaped                                                           |
| `{{.url}}`            | `siteUrl` plus the page route                                                    |
| `{{.home}}`           | the route of the root page                                                       |
| `{{.base}}`           | the base, such as `/docs`, or empty                                              |
| `{{.markdown}}`       | the route of the Markdown copy                                                   |
| `{{.markdownLink}}`   | a "View as Markdown" button that opens the copy                                  |
| `{{.image}}`          | the URL of the page's social card; empty without `og`                            |
| `{{.updated}}`        | a `p.charon-docs-updated` with the last commit date                              |
| `{{.nav}}`            | a `details` menu for phones and a sticky `nav`                                   |
| `{{.content}}`        | the rendered page; wrap it in `.charon`                                          |
| `{{.contentsInline}}` | "On this page" for narrow screens, to put above the content                      |
| `{{.contents}}`       | the "On this page" column                                                        |
| `{{.footer}}`         | the previous and next links                                                      |
| `{{.meta}}`           | the icon, description, Open Graph and Twitter tags, with the card if `og` is set |
| `{{.head}}`           | extra head tags: the KaTeX stylesheet, and the `font` stylesheet and family      |

## The default

Start from Charon's own template:

```html
<!doctype html>
<html lang="{{.lang}}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{{.documentTitle}}</title>
    <link rel="canonical" href="{{.url}}" />
    <link rel="alternate" type="text/markdown" href="{{.markdown}}" />
    <link rel="stylesheet" href="{{.base}}/_charon/docs.css" />
    {{.meta}} {{.head}}
    <script type="module" src="{{.base}}/_charon/docs.js"></script>
  </head>
  <body>
    <main class="charon-docs-layout">
      {{.nav}}
      <div class="charon-docs-main">
        <article class="charon">
          <div class="charon-docs-title">
            <h1>{{.title}}</h1>
            {{.markdownLink}}
          </div>
          {{.contentsInline}} {{.content}}
        </article>
        {{.updated}} {{.footer}}
      </div>
      {{.contents}}
    </main>
  </body>
</html>
```

The package ships it as `docs-template.html`, with its layout in
`docs-layout.css`. It follows the reader's light or dark system theme and has
no theme button; [Light and dark](labels.md#light-and-dark) shows how to add
one.

## Logic

Every placeholder is a string, and an empty one is false, so the template can
branch on it:

```html
{{with .description}}<meta name="description" content="{{.}}" />{{end}} {{if
.image}}<meta property="og:image" content="{{.image}}" />{{end}}
```

`{{define}}` and `{{template}}` name a block and reuse it, `{{- ` and ` -}}`
trim the white space beside an action, and `{{/* a note */}}` is a comment.
Values hold finished HTML, escaped where the table says so: print them as
they are.

## A template per page

Pass a folder with `--templates`, `"templates"` in `charon.json`, or the Vite
plugin's `templates`, in place of `template`:

```text
templates/
  _base.html   the shell every page shares
  page.html    the docs layout
  home.html    a landing page
```

A page names its template in frontmatter; the rest use `page.html`:

```md
---
template: home
---
```

Files that start with `_` are shared: every template can use their
`{{define}}`s, and a page cannot pick one. Leave a `{{block}}` open in a shared
file and fill it from each template:

```html
<!-- _base.html -->
<!doctype html>
<html lang="{{.lang}}">
  <head>
    <title>{{.documentTitle}}</title>
    <link rel="stylesheet" href="{{.base}}/_charon/docs.css" />
    {{.meta}} {{.head}}
    <script type="module" src="{{.base}}/_charon/docs.js"></script>
  </head>
  <body>
    {{block "body" .}}{{end}}
  </body>
</html>
```

```go-template
{{/* home.html */}}
{{template "_base.html" .}}
{{define "body"}}
<main class="landing">
  <h1>{{.name}}</h1>
  <article class="charon">{{.content}}</article>
</main>
{{end}}
```

Each template gets its own copy of the shared files, so the `body` that
`home.html` defines never reaches a page on `page.html`. A template uses a
shared file only where it calls it: one that never does is a whole page of its
own.

A page that names a template the folder lacks fails the build, and so does a
`template` in frontmatter without a folder. Give `template` or `templates`,
not both. A folder inside the docs is not served; neither is a `template`
file.

## Layout

`{{.nav}}`, the main column and `{{.contents}}` are three siblings, so a
three-column grid lays them out. `docs-layout.css` does that, and stacks them
on narrow screens.

Keep `{{.head}}` in the `head`: pages with math put KaTeX's stylesheet there,
and `font` puts its stylesheet and family there.
With the CLI, keep the `_charon/docs.css` and `_charon/docs.js` tags too, or
add your own.

## Turn off keys

The CLI's script reads two switches from the `html` element:
`<html lang="{{.lang}}" data-charon-docs-arrow-keys="off" data-charon-docs-search-key="off">`.

`data-charon-docs-arrow-keys="off"` stops <kbd>←</kbd> and <kbd>→</kbd> from turning
pages; `data-charon-docs-search-key="off"` frees <kbd>Ctrl</kbd> <kbd>K</kbd>.
