/// <reference path="./markdown-it-plugins.d.ts" />

import MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import sub from 'markdown-it-sub'
import sup from 'markdown-it-sup'
import footnote from 'markdown-it-footnote'
import deflist from 'markdown-it-deflist'
import abbr from 'markdown-it-abbr'
import ins from 'markdown-it-ins'
import mark from 'markdown-it-mark'
import taskLists from 'markdown-it-task-lists'
import { calloutPlugin } from './callouts.ts'
import { commentPlugin } from './comments.ts'
import { containerPlugin, type Containers } from './containers.ts'
import { curlyAttributes } from './curly-attributes.ts'
import { quickEmoji } from './emoji.ts'
import { examplePlugin, type ExampleSlots } from './example-syntax.ts'
import { stripFrontmatter } from './frontmatter.ts'
import { headingIdPlugin } from './headings.ts'
import type { IdScope } from './ids.ts'
import { mathFences, mathSyntax } from './math.ts'
import type { Fences } from './render-code.ts'
import { refPlugin } from './refs.ts'
import { tagPlugin } from './tag-syntax.ts'

export type MarkdownOptions = {
  fences?: Fences
  /** `::: name` blocks to add to Charon's own, replace or turn off. */
  containers?: Containers
  math?: boolean
}

export type SyntaxOptions = Pick<MarkdownOptions, 'containers'>

export type RenderOptions = {
  sourceLines?: boolean
  ids?: IdScope
  examples?: ExampleSlots
}

const wrappedTokenTypes = ['fence', 'code_block', 'html_block', 'math_block']

function sourceLinePlugin(md: MarkdownIt) {
  md.core.ruler.push('source_line', (state) => {
    if (!state.env?.sourceLines) return
    const tokens: typeof state.tokens = []
    for (const token of state.tokens) {
      if (!token.map) {
        tokens.push(token)
        continue
      }
      const [start, mapEnd] = token.map
      const end = mapEnd - 1
      if (token.nesting >= 0 && !wrappedTokenTypes.includes(token.type)) {
        token.attrSet('data-source-line-start', String(start))
        token.attrSet('data-source-line-end', String(end))
        tokens.push(token)
      } else if (wrappedTokenTypes.includes(token.type)) {
        const open = new state.Token('html_block', '', 0)
        open.content = `<div data-source-line-start="${start}" data-source-line-end="${end}">\n`
        const close = new state.Token('html_block', '', 0)
        close.content = '</div>\n'
        tokens.push(open, token, close)
      } else {
        tokens.push(token)
      }
    }
    state.tokens = tokens
  })
}

export function createSyntax({
  fences,
  containers,
  math = true,
}: MarkdownOptions = {}): MarkdownIt {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: false })
    .use(commentPlugin)
    .use(sub)
    .use(sup)
    .use(footnote)
    .use(deflist)
    .use(abbr)
    .use(quickEmoji)
    .use(ins)
    .use(mark)
    .use(taskLists)
    .use(curlyAttributes)
  if (math) md.use(mathSyntax)
  md.use(refPlugin)
  if (math && (!fences || !Object.hasOwn(fences, 'math'))) md.use(mathFences)
  return md
    .use(examplePlugin)
    .use(calloutPlugin)
    .use(containerPlugin, containers)
    .use(tagPlugin)
    .use(headingIdPlugin)
    .use(sourceLinePlugin)
    .use(headingsOnlyPlugin)
}

function headingsOnlyPlugin(md: MarkdownIt) {
  md.core.ruler.after('block', 'headings_only', (state) => {
    if (!state.env?.headingsOnly) return
    state.tokens = state.tokens.filter(
      (token, i, all) =>
        token.type !== 'inline' ||
        all[i - 1]?.type === 'heading_open' ||
        token.content.includes('[^'),
    )
  })
}

export function normalizeNewlines(source: string): string {
  return source.replace(/\r\n?/g, '\n')
}

const DEFAULTS: Containers = {}
const shared = new WeakMap<Containers, MarkdownIt>()

export function sharedSyntax({
  containers = DEFAULTS,
}: SyntaxOptions = {}): MarkdownIt {
  let syntax = shared.get(containers)
  if (!syntax) shared.set(containers, (syntax = createSyntax({ containers })))
  return syntax
}

export function parseNote(
  source: string,
  {
    headingsOnly = false,
    ...syntax
  }: SyntaxOptions & { headingsOnly?: boolean } = {},
): Token[] {
  return sharedSyntax(syntax).parse(
    stripFrontmatter(normalizeNewlines(source)),
    {
      headingsOnly,
    },
  )
}
