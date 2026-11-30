import MarkdownIt from 'markdown-it'
import attrs from 'markdown-it-attrs'
import { expect, test } from 'vitest'
import { curlyAttributes } from './curly-attributes.ts'

const blocks = [
  'Plain text with no braces.',
  'A paragraph {.lead}',
  '# Heading {#top .big}',
  '## Heading with *em*{.e} inside',
  '![image](a.png){width=200}',
  'Inline `code`{.c} and **strong**{.s}',
  'Braces { in prose } that are no attributes.',
  '---{#rule}',
  '***',
  '{.only-attrs}',
  '- one\n- two {.item}\n- three',
  '- a\n- b\n{.list}',
  '- first\n  {.soft}\n- second',
  '1. one\n2. two\n\n{.ordered}',
  '> quoted {.q}\n> more',
  '| A | B | C |\n| - | - | - |\n| 1 {colspan=2} | 3 |\n| 4 | 5 {rowspan=2} | 6 |\n| 7 | 8 |',
  '| A | B |\n| - | - |\n| 1 | 2 |',
  '{.table-attrs}',
  '```js {.wide}\nconst x = { a: 1 }\n```',
  '```\nplain { fence }\n```',
  '    indented {.no}',
  'line one\n{.softbreak}\nline two',
  'Text ending in braces {}',
  '<div>html {.no}</div>',
  'Term\n: definition {.d}',
]

function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    return state / 0x7fffffff
  }
}

test('attributes land where the unwindowed plugin puts them, in any arrangement of blocks', () => {
  const plain = new MarkdownIt({ html: true }).use(attrs)
  const windowed = new MarkdownIt({ html: true }).use(curlyAttributes)
  for (let seed = 1; seed <= 400; seed++) {
    const random = seeded(seed)
    const count = 1 + Math.floor(random() * 14)
    const parts: string[] = []
    for (let i = 0; i < count; i++) {
      const separator = random() < 0.2 ? '\n' : '\n\n'
      parts.push(blocks[Math.floor(random() * blocks.length)]! + separator)
    }
    const source = parts.join('')
    expect(windowed.render(source), source).toBe(plain.render(source))
  }
})
