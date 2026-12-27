---
title: Markdown syntax
nav: Syntax
description: Every piece of Markdown Charon reads, each with its source and output.
---

Each example shows the source, then what Charon renders from it. Charon reads
CommonMark and GFM, plus the extensions below.

## Text

```example
**Bold**, *italic*, ***both*** and ~~struck~~.

==Marked==, ++inserted++, H~2~O and x^2^.

Use `inline code` for names and commands.
```

End a line with two spaces or a backslash to break it inside a paragraph. Put a
`\` before a character to show it as is: `\*not italic\*`.

## Headings

```example
## Section
### Subsection
#### Detail
```

Every heading gets an id from its text, so `## Set up` gets `set-up`. Two
headings with one text get `set-up` and `set-up-1`. Set your own with
`{#id}`: `## Plans {#plans}`.

## Lists

```example
- Oars
- Coins
  - Silver

1. Board
2. Cross
3. Land

- [x] Pay the fare
- [ ] Look back
```

## Quotes and rules

```example
> The river is wide.

---

Three dashes draw a rule.
```

## Callouts

```example
> [!NOTE]
> The ferry leaves at dusk.

> [!WARNING] Exact fare
> The ferryman gives no change.

> [!TIP]- Click to open
> Bring a coin for the way back.
```

- Start a quote with a type in brackets, such as `[!NOTE]`.
- Text after the type becomes the title. Without it, the type is the title.
- Put `-` after the type to fold the callout shut, or `+` to fold it but start
  open.

The type sets the color:

| Color  | Types                                                        |
| ------ | ------------------------------------------------------------ |
| Blue   | `note`, `info`, `todo`, `abstract`, `summary`, `tldr`        |
| Green  | `tip`, `hint`, `success`, `check`, `done`                    |
| Purple | `important`, `example`                                       |
| Amber  | `warning`, `caution`, `attention`, `question`, `help`, `faq` |
| Red    | `danger`, `error`, `failure`, `fail`, `missing`, `bug`       |
| Gray   | `quote`, `cite`                                              |

Any other type shows in blue. Case does not matter.

## Links and images

```example
[Charon](https://charon.zerousers.com) or just https://charon.zerousers.com

![A boat](/_assets/boat.svg){width=160}
```

Bare URLs become links. `{width=…}` sets an image's width. An image link to a
YouTube video becomes an embedded player.

## Tables

```example
| Coin   | Weight | Value |
| :----- | -----: | :---: |
| Obol   |  0.7 g |   1   |
| Drachm |  4.3 g |   6   |
```

Colons in the second row align a column left, right or center.

## Footnotes

```example
The fare was one obol.[^1]

[^1]: A small silver coin.
```

## Definitions and abbreviations

```example
Styx
: The river between the worlds.

Charon reads HTML too.

*[HTML]: HyperText Markup Language
```

## Emoji

```example
:boat: :coin: :white_check_mark:
```

## Attributes

```example
A paragraph with a class. {.lead}

[A link](https://example.com){target=_blank rel=noopener}
```

`{.class}`, `{#id}` and `{key=value}` set attributes on the element before
them.

## Math

```example
Inline: $E = mc^2$

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$
```

LaTeX's own delimiters work too: `\(...\)` for inline math, and `\[` and
`\]` around display math on lines of their own. A `\[` inside a sentence
stays an escaped bracket. A ` ```math ` fence is display math as well.

KaTeX draws the math. Pages with math need KaTeX's stylesheet; an
[Elysium](https://elysium.zerousers.com) docs site adds it for you.

## HTML

```example
<details>
  <summary>Spoiler</summary>
  The ferryman never rows back empty.
</details>
```

Raw HTML passes through as written. Sanitize the output if the source comes
from users.

## Comments

```example
The river is cold. %%Check this before launch.%%

%%
Nothing here shows.
%%
```

Text between `%%` marks stays in the source and out of the output, on one line
or across many.

Links between notes, embeds, tags and block ids have
[a page of their own](notes.md). Code blocks, tables from CSV and diagrams are
on [Code blocks](code.md).
