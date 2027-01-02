import type {
  Container,
  ContainerDrawing,
  ContainerNode,
  ContainerOptions,
  OptionList,
} from './containers.ts'
import { escapeHtml } from './escape-html.ts'

type Draw = (node: ContainerNode) => ContainerDrawing
type Block = Required<OptionList> & { draw: Draw }
type BlockOf = Block & { part: Block & { name: string } }

const MAX_COLUMNS = 12
const UNTITLED = 'Untitled'
const HEIGHTS = new Set(['small', 'medium', 'large'])
const GAPS = new Set(['none', 'small', 'medium', 'large'])
const ALIGNS = new Set(['start', 'center', 'end', 'stretch'])
const JUSTIFIES = new Set(['start', 'center', 'end', 'between'])
const DIRECTIONS = new Set(['horizontal', 'vertical'])
const MARKERS = new Set(['circle', 'number', 'check'])

function pick(options: ContainerOptions, name: string, allowed: Set<string>) {
  const value = options[name]?.toLowerCase()
  return value !== undefined && allowed.has(value) ? value : undefined
}

const isOn = (options: ContainerOptions, name: string) =>
  options[name] !== undefined && options[name] !== 'false'

const flag = (on: boolean) => (on ? '' : undefined)

const clampColumns = (count: number) =>
  Math.min(MAX_COLUMNS, Math.max(1, count))

/** The count an option gives, if it gives one. */
const countOf = (value = '') =>
  /^\d{1,2}$/.test(value) ? clampColumns(Number(value)) : undefined

const spanOf = ({ options }: ContainerNode) => countOf(options.span) ?? 1

/** The columns of a grid: its `col`, or enough for everything in one row. */
function columnsOf({ options, parts, blockCount }: ContainerNode) {
  const needed = parts.reduce(
    (sum, part) => sum + spanOf(part),
    blockCount - parts.length,
  )
  const count = countOf(options.col) ?? clampColumns(needed)
  return { count, oneRow: needed <= count }
}

function hash(text: string): string {
  let value = 5381
  for (let i = 0; i < text.length; i++)
    value = ((value * 33) ^ text.charCodeAt(i)) >>> 0
  return value.toString(36)
}

const titled = (tag: string, title: string, className = 'layout-title') =>
  `<${tag} class="${className}" data-option="title">${escapeHtml(title)}</${tag}>`

const titleOf = ({ options }: ContainerNode, fallback = '') =>
  options.title?.trim() || fallback

const cells = (attributes: Record<string, string | undefined>) => ({
  before: `<div class="layout-cells"${Object.entries(attributes)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${name}="${escapeHtml(value!)}"`)
    .join('')}>`,
  after: '</div>',
})

const grid: BlockOf = {
  options: ['col', 'gap', 'align'],
  flags: [],
  part: {
    name: 'col',
    options: ['span', 'align'],
    flags: [],
    draw: (col) => {
      const { options, parent } = col
      const span = Math.min(spanOf(col), columnsOf(parent!).count)
      return {
        attributes: {
          class: 'layout-col',
          style: span > 1 ? `--layout-span:${span}` : undefined,
          'data-wide': flag(span > 1),
          'data-align': pick(options, 'align', ALIGNS),
        },
      }
    },
  },
  draw: (node) => {
    const { options, blockCount } = node
    const { count, oneRow } = columnsOf(node)
    const across = oneRow ? blockCount : count
    return {
      attributes: { class: 'layout layout-grid' },
      ...cells({
        style: `--layout-columns:repeat(${count},minmax(0,1fr))`,
        'data-columns': across > 2 ? 'many' : 'few',
        'data-gap': pick(options, 'gap', GAPS),
        'data-align': pick(options, 'align', ALIGNS),
      }),
    }
  },
}

const stack: BlockOf = {
  options: ['direction', 'gap', 'align', 'justify', 'wrap'],
  flags: ['wrap'],
  part: {
    name: 'item',
    options: ['grow'],
    flags: ['grow'],
    draw: ({ options }) => ({
      attributes: {
        class: 'layout-item',
        'data-grow': flag(isOn(options, 'grow')),
      },
    }),
  },
  draw: ({ options }) => ({
    attributes: {
      class: 'layout layout-stack',
      'data-direction': pick(options, 'direction', DIRECTIONS) ?? 'vertical',
      'data-gap': pick(options, 'gap', GAPS),
      'data-align': pick(options, 'align', ALIGNS),
      'data-justify': pick(options, 'justify', JUSTIFIES),
      'data-wrap': options.wrap === 'false' ? 'false' : undefined,
    },
  }),
}

const steps: BlockOf = {
  options: ['direction', 'marker'],
  flags: [],
  part: {
    name: 'step',
    options: ['title', 'done'],
    flags: ['done'],
    draw: (step) => {
      const done = isOn(step.options, 'done')
      const title = titleOf(step)
      const role = done ? 'role="img" aria-label="Done"' : 'aria-hidden="true"'
      return {
        attributes: {
          class: 'layout-step',
          role: 'listitem',
          'data-done': flag(done),
        },
        before:
          `<span class="layout-mark" data-toggle="done" ${role}></span>` +
          (title && titled('p', title)),
      }
    },
  },
  draw: ({ options }) => ({
    attributes: { class: 'layout layout-steps' },
    ...cells({
      role: 'list',
      'data-direction': pick(options, 'direction', DIRECTIONS) ?? 'vertical',
      'data-marker': pick(options, 'marker', MARKERS) ?? 'circle',
    }),
  }),
}

const accordion: BlockOf = {
  options: ['single'],
  flags: ['single'],
  part: {
    name: 'panel',
    options: ['title', 'open'],
    flags: ['open'],
    draw: (panel) => {
      const { parts, options, source } = panel.parent!
      const open = isOn(panel.options, 'open')
      const single = isOn(options, 'single')
      const first = parts.find((part) => isOn(part.options, 'open'))
      return {
        tag: 'details',
        attributes: {
          class: 'layout-panel',
          name: single ? `accordion-${hash(source)}` : undefined,
          open: flag(open && (!single || first === panel)),
        },
        before: titled('summary', titleOf(panel, UNTITLED)),
      }
    },
  },
  draw: () => ({ attributes: { class: 'layout layout-accordion' } }),
}

const tabs: BlockOf = {
  options: [],
  flags: [],
  part: {
    name: 'tab',
    options: ['title', 'open'],
    flags: ['open'],
    draw: (tab) => ({
      tag: 'section',
      attributes: {
        class: 'layout-tab',
        'data-open': flag(isOn(tab.options, 'open')),
      },
      before: titled('p', titleOf(tab, UNTITLED)),
    }),
  },
  draw: () => ({ attributes: { class: 'layout layout-tabs' } }),
}

const slider: BlockOf = {
  options: ['show', 'height', 'gap'],
  flags: [],
  part: {
    name: 'slide',
    options: [],
    flags: [],
    draw: () => ({ attributes: { class: 'layout-slide' } }),
  },
  draw: ({ options }) => {
    const show = /^\d{1,2}(\.\d+)?$/.test(options.show ?? '')
      ? clampColumns(Number(options.show))
      : 1
    return {
      attributes: {
        class: 'layout layout-slider',
        'data-height': pick(options, 'height', HEIGHTS),
        'data-gap': pick(options, 'gap', GAPS),
      },
      ...cells({
        style:
          show > 1
            ? `--layout-show:${show};--layout-gaps:${Math.ceil(show) - 1}`
            : undefined,
      }),
    }
  },
}

const spoiler: Block = {
  options: ['title', 'open'],
  flags: ['open'],
  draw: (node) => ({
    tag: 'details',
    attributes: {
      class: 'layout layout-spoiler',
      open: flag(isOn(node.options, 'open')),
    },
    before: titled('summary', titleOf(node, 'Spoiler')),
  }),
}

/** The callout tone of each type an alert takes. */
const ALERTS = new Map([
  ['info', 'info'],
  ['success', 'tip'],
  ['warning', 'warning'],
  ['danger', 'danger'],
])
const ALERT_TYPES = new Set(ALERTS.keys())

const alert: Block = {
  options: ['type'],
  flags: [],
  draw: ({ options }) => {
    const type = pick(options, 'type', ALERT_TYPES) ?? 'info'
    return {
      tag: 'blockquote',
      attributes: {
        class: `callout callout-${ALERTS.get(type)}`,
        'data-callout': type,
      },
      before: `<p class="callout-title">${type[0]!.toUpperCase()}${type.slice(1)}</p>`,
    }
  },
}

/** The containers Charon draws unless `containers` changes them. */
export const defaultContainers = {
  grid,
  stack,
  steps,
  accordion,
  tabs,
  slider,
  spoiler,
  alert,
} satisfies Readonly<Record<string, Container>>
