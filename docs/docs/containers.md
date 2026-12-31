---
title: Containers
description: Read ::: blocks of your own and draw each as your own HTML.
---

A container is a block between `::: name` and `:::`:

```md
::: card {title="Low tide"}
The ferry leaves **later**.
:::
```

[Layouts](syntax.md#layouts) shows the ones Charon has. Pass `containers` to add
your own, replace one or turn one off:

```ts
import {
  createRenderer,
  defaultContainers,
  type Containers,
} from '@memomori-app/charon'

const containers: Containers = {
  card: {
    draw: ({ options }, { escapeHtml }) => ({
      tag: 'section',
      attributes: { class: 'card' },
      before: options.title && `<h2>${escapeHtml(options.title)}</h2>`,
    }),
  },
  note: defaultContainers.alert,
  slider: null,
}

const renderer = createRenderer({ containers })
const html = await renderer.render(source)
```

```html
<section data-container="card" class="card">
  <h2>Low tide</h2>
  <p>The ferry leaves <strong>later</strong>.</p>
</section>
```

Here `::: note` draws an alert, and `::: slider` stays text, as does any
name no one gave. A name is lowercase letters, digits, `-` and `_`, and starts
with a letter.

To change a built-in block a little, wrap its `draw`:

```ts
const { grid } = defaultContainers
const containers: Containers = {
  grid: {
    ...grid,
    draw: (node) => {
      const drawing = grid.draw(node)
      const { attributes } = drawing
      return { ...drawing, attributes: { ...attributes, id: node.options.id } }
    },
  },
}
```

## Syntax

- `:::` closes the last container opened. Three colons work at every level, and
  more mean the same.
- Options go in braces: `{columns=2 title="Near bank" wide}`. Quote a value with
  spaces. An option without a value is `true`.
- A container without its `:::` runs to the end of what holds it.
- A `:::` in a code block or a list item belongs to that.

## Draw

`draw` gets the container and returns what goes around its content:

| Returned     | Is                                           |
| ------------ | -------------------------------------------- |
| `tag`        | the element; default: `div`                  |
| `attributes` | its attributes; an undefined one is left out |
| `before`     | HTML inside the element, before the content  |
| `after`      | HTML inside the element, after the content   |

Attributes are escaped for you. `true` writes an attribute without a value.

`before` and `after` are HTML. Pass an option through `escapeHtml`, from the
second argument, before you put it there, or a title such as `a < b` breaks the
page.

Every element also gets `data-container` with the name.

It reads:

| Property     | Holds                                                       |
| ------------ | ----------------------------------------------------------- |
| `name`       | the name, in lowercase                                      |
| `options`    | its options, as strings, with their names in lowercase      |
| `parts`      | its [parts](#parts), each with its own `name` and `options` |
| `blockCount` | how many blocks it holds, parts and others                  |
| `parent`     | the container a part belongs to                             |
| `source`     | its Markdown                                                |
| `closed`     | whether a `:::` closes it                                   |

In an editor such as MemoMori's Live view, a writer can click the text of an
option to change it. Mark the element that shows it with
`data-option="title"`, or with `data-toggle="done"` when a click turns the
option on and off.

## Parts

`part` names the blocks a container is made of:

```ts
const containers: Containers = {
  recipe: {
    part: { name: 'part', draw: () => ({ attributes: { class: 'part' } }) },
    draw: ({ parts }) => ({
      attributes: { class: 'recipe', style: `--parts:${parts.length}` },
    }),
  },
}
```

```md
::: recipe
::: part
200 g rice
:::
::: part
Rinse it twice.
:::
:::
```

A part belongs to its container, so other containers can use its name. Directly
inside its container the name means the part, and anywhere else the block:

```ts
const containers: Containers = {
  foo: { part: { name: 'item' } },
  bar: { part: { name: 'item' } },
  baz: {},
  item: {},
}
```

| `::: item` is | It is             |
| ------------- | ----------------- |
| inside `foo`  | the part of `foo` |
| inside `bar`  | the part of `bar` |
| inside `baz`  | the block `item`  |
| in nothing    | the block `item`  |

Without a block of that name, it stays text.

## A title after the name

With `titleLine: true`, the words after the name become its `title` option, so
`::: card Low tide` works too. Otherwise a line with other words stays text.

## Unknown options

List the `options` a block or its part takes, and `findUnknownOptions` finds the
others. The built-in blocks list theirs.

```ts
const containers: Containers = {
  card: { options: ['title', 'width'] },
}

findUnknownOptions('::: card {widht=half}\n:::', { containers })
// [{ container: 'card', option: 'widht', known: ['title', 'width'],
//    line: 0, from: 10, to: 15 }]
```

They never stop a note from rendering. Without a list, a block takes any option.

## Pass them on

Give the renderer to whatever reads a part of a note, so a section ends where
its container does. `{ containers }` works too:

```ts
extractToc(source, renderer)
findSection(source, ['Fares'], renderer)
noteTags(source, renderer)
```

`renderStaticPage` and `fillEmbeds` take them from their `renderer`. A heading
in a container starts a section, unless `draw` returns a `blockquote`.

Define `containers` once, outside your functions. Charon keeps one parser for
each object, so a new one on every call is slow.
