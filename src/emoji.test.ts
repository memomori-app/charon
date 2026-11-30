import MarkdownIt from 'markdown-it'
import { full as emoji } from 'markdown-it-emoji'
import { expect, test } from 'vitest'
import { quickEmoji } from './emoji.ts'

const plain = new MarkdownIt({ html: true, linkify: true }).use(emoji)
const quick = new MarkdownIt({ html: true, linkify: true }).use(quickEmoji)

const shortcuts = [
  '>:(',
  ':")',
  '</3',
  '<\\3',
  ':/',
  ":'(",
  ':,(',
  ':(',
  '<3',
  ']:(',
  'o:)',
  '0:-)',
  ":')",
  ':,-D',
  ':*',
  'x-)',
  'X-)',
  ':|',
  ':-O',
  ':@',
  ':D',
  ':)',
  ']:-)',
  ":,'(",
  ';(',
  ';-(',
  ':P',
  '8-)',
  'B-)',
  ',:(',
  ',:-)',
  ':s',
  ':-$',
  ';)',
  ';-)',
]

test.each([
  ...shortcuts.flatMap((shortcut) => [
    shortcut,
    `a ${shortcut} b`,
    `a${shortcut}b`,
    `**${shortcut}**`,
  ]),
  ':smile: and :+1: and :not_an_emoji:',
  '`:smile:` in code, :smile: outside',
  'http://example.com/:smile: and <https://example.com/a:)>',
  '[:smile: link](https://example.com) :heart:',
  'entities &#58;) &#58;smile&#58; &lt;3',
  'escaped \\:smile\\: and \\<3',
  'no emoji here, just text - and (parens)',
  '# Heading :rocket:\n\n- item ;)\n- item <3\n\n> quote 8-)',
])('%s renders as the plain plugin renders it', (source) => {
  expect(quick.render(source)).toBe(plain.render(source))
})

function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    return state / 0x7fffffff
  }
}

const fragments = [
  ...shortcuts,
  ':',
  '::',
  ':smile',
  'smile:',
  ':smile:',
  ':heart:',
  ':+1:',
  ':-1:',
  ':100:',
  ':smiley_cat:',
  ':not_a_name:',
  'o',
  'x',
  'B',
  '8',
  '0',
  ',',
  ';',
  '<',
  '>',
  ']',
  '-',
  ')',
  '(',
  "'",
  '"',
  'D',
  'P',
  's',
  'a',
  'word',
  ' ',
  ' ',
  '\n',
  '`',
  '*',
  '_',
  '[',
  '](https://a.example/:)',
  'https://b.example/x:D',
  '<https://c.example/;)>',
  '&#58;',
  '\\',
  '#tag',
  '日本',
  '😀',
  ' ',
]

test('random text renders as the plain plugin renders it', () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const random = seeded(seed)
    const count = 1 + Math.floor(random() * 16)
    let source = ''
    for (let i = 0; i < count; i++)
      source += fragments[Math.floor(random() * fragments.length)]!
    expect(quick.render(source), source).toBe(plain.render(source))
  }
})
