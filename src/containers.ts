import type MarkdownIt from 'markdown-it'
import type StateBlock from 'markdown-it/lib/rules_block/state_block.mjs'
import type Token from 'markdown-it/lib/token.mjs'
import { CharonError } from './errors.ts'
import { escapeHtml } from './escape-html.ts'
import { defaultContainers } from './layouts.ts'

export { defaultContainers } from './layouts.ts'

export type ContainerOptions = Readonly<Record<string, string | undefined>>

/** A `::: name` block of a note, as its `draw` gets it. */
export type ContainerNode = {
  name: string
  options: ContainerOptions
  /** The options written without the value they need, which do nothing. */
  valueless?: readonly string[]
  /** Whether a `:::` closes it, or it ran to the end of what holds it. */
  closed: boolean
  /** The Markdown it was written as, with its `:::` lines. */
  readonly source: string
  /** The parts inside it, in order. */
  parts: readonly ContainerNode[]
  /** How many blocks it holds, its parts and any others. */
  blockCount: number
  /** The block a part belongs to; undefined on a block. */
  parent?: ContainerNode
}

export type ContainerDrawing = {
  /** The element around the content; default: `div`. */
  tag?: string
  /**
   * Its attributes, escaped for you. `true` writes the name alone; `false` and
   * undefined leave it out.
   */
  attributes?: Readonly<Record<string, string | number | boolean | undefined>>
  /**
   * HTML inside the element, before the content. Pass an option through
   * `escapeHtml` first, since a note can hold anything. An editor lets a writer change
   * an option in place where it finds `data-option="title"` on the element that
   * shows it, or `data-toggle="done"` on one that turns it on and off.
   */
  before?: string
  /** HTML inside the element, after the content. */
  after?: string
}

export type ContainerTools = {
  /** Makes text safe to put in `before` and `after`. */
  escapeHtml: (text: string) => string
}

export type DrawContainer = (
  node: ContainerNode,
  tools: ContainerTools,
) => ContainerDrawing

export type Container = OptionList & {
  /**
   * The blocks it is made of, read only directly inside it. Other containers
   * can use the same name, for a part of their own or for a block.
   */
  part?: OptionList & { name: string; draw?: DrawContainer }
  draw?: DrawContainer
}

/** What a note may write after the name of a block or part. */
export type OptionList = {
  /**
   * The options it takes, in lowercase, so `findUnknownOptions` can find the
   * others. Without them it takes any.
   */
  options?: readonly string[]
  /**
   * The ones of `options` that are on or off, so their name alone turns them on.
   * Without this list any name alone does.
   */
  flags?: readonly string[]
}

/**
 * Containers by the name after `:::`, in lowercase, over Charon's own: a new
 * name adds one, a known one replaces it and `null` turns it off. An undefined
 * one changes nothing.
 */
export type Containers = Readonly<Record<string, Container | null | undefined>>

export type UnknownOption = {
  /** The name of the block or part it is on. */
  container: string
  option: string
  /** The options it could have been. */
  known: readonly string[]
  /** Set when the container takes the option, but not without a value. */
  needsValue?: true
}

export type ContainerLine =
  | { kind: 'open'; name: string; options: ContainerOptions }
  | { kind: 'close' }

/** On the element of every container, with its name. */
export const CONTAINER_ATTR = 'data-container'

const NAME_RE = /^[a-z][a-z\d_-]*$/
const OPEN_RE = /^:{3,}[ \t]*([a-z][\w-]*)(?![\w-])[ \t]*(.*)$/i
const CLOSE_RE = /^:{3,}[ \t]*$/
const ANY_OPEN_RE = /^:{3,}[ \t]*[^\s:]/
const FENCE_RE = /^(`{3,}(?=[^`]*$)|~{3,})/
const LIST_RE = /^(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$)/
const OPTION_RE =
  /([^\s"'={}]+)(?:=(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\s"'{}]+)))?/g

export type WrittenOption = {
  /** Its name, in lowercase. */
  name: string
  /** Its value, or undefined when only its name is there. */
  value?: string
  /** Where its name starts in the line, and where the option ends. */
  from: number
  to: number
}

/**
 * The options on a container's line, in order, such as `col="2"` in
 * `::: grid col="2"`. Braces around them change nothing. Any other word is an
 * option without a value.
 */
export function writtenOptions(line: string): WrittenOption[] {
  const rest = OPEN_RE.exec(line)?.[2] ?? ''
  const start = line.length - rest.length
  return [...rest.matchAll(OPTION_RE)].map((match) => {
    const [text, name, double, single, bare] = match
    const from = start + match.index
    return {
      name: name!.toLowerCase(),
      value: (double ?? single)?.replace(/\\(.)/g, '$1') ?? bare,
      from,
      to: from + text.length,
    }
  })
}

/** An option as Charon's docs write it, such as `title="Near bank"`. */
export const optionText = (name: string, value = 'true') =>
  `${name}="${value.replace(/["\\]/g, '\\$&')}"`

const needsValue = ({ options, flags }: OptionList, name: string) =>
  flags !== undefined && !flags.includes(name) && !!options?.includes(name)

const builtInLists = (name: string): OptionList[] =>
  Object.entries<Container>(defaultContainers).flatMap(([block, container]) => [
    ...(block === name ? [container] : []),
    ...(container.part?.name === name ? [container.part] : []),
  ])

const quoted = (value: string) =>
  value.replace(/\\.|"/g, (found) => (found === '"' ? '\\"' : found))

/**
 * The line of a built-in container with its options as `name="value"` and
 * without braces. Any other line stays as it is, and so does one with a word
 * that is no option.
 */
export function tidyContainerLine(line: string): string {
  const [, name, rest = ''] = OPEN_RE.exec(line) ?? []
  const lists = name ? builtInLists(name.toLowerCase()) : []
  const body = rest.trim().replace(/^\{(.*)\}$/, '$1')
  const isClear = !body.replace(OPTION_RE, '').trim()
  if (!lists.length || !body.trim() || !isClear) return line
  const written = writtenOptions(line)
  const isText = written.some(
    ({ name, value }) =>
      value === undefined && !lists.some(({ flags }) => flags?.includes(name)),
  )
  if (isText) return line
  const options = written.map(({ name, value, from, to }) => {
    const text = line.slice(from + name.length + 1, to)
    return /^["']/.test(text)
      ? `${name}="${quoted(text.slice(1, -1))}"`
      : optionText(name, value)
  })
  return `${line.slice(0, line.length - rest.length).trimEnd()} ${options.join(' ')}`
}

/** The container `name` stands for, if there is one. */
export function containerNamed(
  name: string,
  containers: Containers = {},
): Container | undefined {
  const given = Object.hasOwn(containers, name) ? containers[name] : undefined
  if (given !== undefined) return given ?? undefined
  return Object.hasOwn(defaultContainers, name)
    ? (defaultContainers as Containers)[name]!
    : undefined
}

/** The options `node` takes, or undefined when it takes any. */
function optionsOf(
  { name, parent }: ContainerNode,
  containers: Containers | undefined,
): readonly string[] | undefined {
  const container = containerNamed(parent?.name ?? name, containers)
  return parent ? container?.part?.options : container?.options
}

/** The options `node` is written with that it does not take as written. */
export function unknownOptions(
  node: ContainerNode,
  containers?: Containers,
): UnknownOption[] {
  const known = optionsOf(node, containers)
  if (!known) return []
  const container = node.name
  return [
    ...Object.keys(node.options)
      .filter((option) => !known.includes(option))
      .map((option) => ({ container, option, known })),
    ...(node.valueless ?? []).map((option) => ({
      container,
      option,
      known,
      needsValue: true as const,
    })),
  ]
}

/** Reads a line, without its indent or quote marks, as a container's `:::`. */
export function containerLine(text: string): ContainerLine | null {
  if (CLOSE_RE.test(text)) return { kind: 'close' }
  const open = OPEN_RE.exec(text)
  if (!open) return null
  const options: Record<string, string> = Object.create(null)
  for (const { name, value } of writtenOptions(text))
    options[name] = value ?? 'true'
  return { kind: 'open', name: open[1]!.toLowerCase(), options }
}

function takenOptions(line: string, list: OptionList) {
  const options: Record<string, string> = Object.create(null)
  const valueless = new Set<string>()
  for (const { name, value } of writtenOptions(line))
    if (value === undefined && needsValue(list, name)) valueless.add(name)
    else options[name] = value ?? 'true'
  return { options, ...(valueless.size && { valueless: [...valueless] }) }
}

const textOf = (state: StateBlock, line: number) =>
  state.src.slice(state.bMarks[line]! + state.tShift[line]!, state.eMarks[line])

function closingLine(state: StateBlock, start: number, end: number) {
  let depth = 1
  let fence: string | null = null
  let item: number | null = null
  let line = start + 1
  for (; line < end; line++) {
    if (state.isEmpty(line)) continue
    const indent = state.sCount[line]! - state.blkIndent
    if (indent < 0) break
    if (item !== null && indent >= item) continue
    item = null
    const text = textOf(state, line)
    if (fence) {
      const run = /^(`+|~+)[ \t]*$/.exec(text)?.[1]
      if (indent < 4 && run?.[0] === fence[0] && run.length >= fence.length)
        fence = null
      continue
    }
    if (indent >= 4) continue
    fence = FENCE_RE.exec(text)?.[1] ?? null
    if (fence) continue
    const bullet = LIST_RE.exec(text)
    if (bullet) item = indent + bullet[0].trimEnd().length + 1
    else if (CLOSE_RE.test(text)) depth--
    else if (ANY_OPEN_RE.test(text)) depth++
    if (depth === 0) return { line, closed: true }
  }
  return { line, closed: false }
}

function parse(state: StateBlock, from: number, to: number) {
  const { lineMax, parentType } = state
  state.lineMax = to
  state.parentType = 'root'
  state.md.block.tokenize(state, from, to)
  state.lineMax = lineMax
  state.parentType = parentType
}

/** A container whose content is read, and the tokens its drawing fills. */
type Opened = {
  node: ContainerNode & { parts: ContainerNode[] }
  container: Container
  parts: Opened[]
  tokens: { open: Token; before: Token; after: Token; close: Token }
}

const TOOLS: ContainerTools = { escapeHtml }

function drawingOf(node: ContainerNode, container: Container) {
  const run = node.parent ? container.part?.draw : container.draw
  try {
    return run?.(node, TOOLS) ?? {}
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new CharonError(`::: ${node.name} could not be drawn: ${reason}`, {
      cause: error,
    })
  }
}

function draw({ node, container, parts, tokens }: Opened) {
  const drawing = drawingOf(node, container)
  tokens.open.tag = tokens.close.tag = drawing.tag ?? 'div'
  for (const [name, value] of Object.entries(drawing.attributes ?? {}))
    if (value !== undefined && value !== false)
      tokens.open.attrSet(name, value === true ? '' : String(value))
  tokens.before.content = drawing.before ?? ''
  tokens.after.content = drawing.after ?? ''
  parts.forEach(draw)
}

/** Reads `::: name` blocks, and the parts inside them. */
export function containerPlugin(md: MarkdownIt, containers: Containers = {}) {
  for (const [name, container] of Object.entries(containers))
    for (const written of [name, container?.part?.name ?? name])
      if (!NAME_RE.test(written))
        throw new CharonError(
          `A container's name is lowercase letters, digits, - and _, from a letter: ${written}`,
        )
  const around = new WeakMap<StateBlock, Opened>()

  md.block.ruler.before(
    'fence',
    'container',
    (state, start, end, silent) => {
      if (state.sCount[start]! - state.blkIndent >= 4) return false
      if (
        state.src.charCodeAt(state.bMarks[start]! + state.tShift[start]!) !== 58
      )
        return false
      const text = textOf(state, start)
      const written = containerLine(text)
      if (written?.kind !== 'open') return false
      const holder = around.get(state)
      const isPart =
        holder !== undefined &&
        !holder.node.parent &&
        holder.container.part?.name === written.name
      const container = isPart
        ? holder.container
        : containerNamed(written.name, containers)
      if (!container) return false
      if (silent) return true

      const { line, closed } = closingLine(state, start, end)
      const last = closed ? line + 1 : line
      const { blkIndent } = state
      const node: Opened['node'] = {
        name: written.name,
        ...takenOptions(text, isPart ? container.part! : container),
        closed,
        get source() {
          return state.getLines(start, last, blkIndent, false)
        },
        parts: [],
        blockCount: 0,
        ...(isPart && { parent: holder.node }),
      }
      const open = state.push('container_open', 'div', 1)
      open.map = [start, last]
      open.meta = node
      open.attrSet(CONTAINER_ATTR, node.name)
      const before = state.push('container_html', '', 0)
      const from = state.tokens.length
      const opened: Opened = {
        node,
        container,
        parts: [],
        tokens: { open, before, after: before, close: open },
      }
      around.set(state, opened)
      parse(state, start + 1, line)
      if (holder) around.set(state, holder)
      else around.delete(state)
      for (let i = from; i < state.tokens.length; i++) {
        const { level, nesting } = state.tokens[i]!
        if (level === before.level && nesting >= 0) node.blockCount++
      }
      opened.tokens.after = state.push('container_html', '', 0)
      opened.tokens.close = state.push('container_close', 'div', -1)
      state.line = last

      if (isPart) {
        holder.node.parts.push(node)
        holder.parts.push(opened)
      } else draw(opened)
      return true
    },
    { alt: ['paragraph', 'reference', 'blockquote', 'list', 'table'] },
  )

  md.renderer.rules.container_html = (tokens, index) => {
    const { content } = tokens[index]!
    return content && `${content}\n`
  }
}
