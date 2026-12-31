import type {
  Container,
  ContainerDrawing,
  ContainerNode,
  ContainerOptions,
} from './containers.ts'
import { escapeHtml } from './escape-html.ts'

type Draw = (node: ContainerNode) => ContainerDrawing
type Block = { options: readonly string[]; draw: Draw }
type BlockOf = Block & { part: Block & { name: string } }
type Titled = Block & { titleLine: true }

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

/** A count of columns an option gives, or 1. */
const countOf = (value = '') =>
  /^\d{1,2}$/.test(value) ? clampColumns(Number(value)) : 1

function columnsOf(options: ContainerOptions, parts: number) {
  const written = options.columns
  if (written && /^\d{1,2}(:\d{1,2})+$/.test(written)) {
    const widths = written.split(':').slice(0, MAX_COLUMNS).map(Number)
    if (widths.every((width) => width > 0))
      return {
        count: widths.length,
        template: widths.map((width) => `minmax(0,${width}fr)`).join(' '),
      }
  }
  const count = clampColumns(
    written && /^\d{1,2}$/.test(written) ? Number(written) : parts,
  )
  return { count, template: `repeat(${count},minmax(0,1fr))` }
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
  options: ['columns', 'gap', 'align'],
  part: {
    name: 'col',
    options: ['span', 'align'],
    draw: ({ options }) => {
      const span = countOf(options.span)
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
  draw: ({ options, blockCount }) => {
    const { count, template } = columnsOf(options, blockCount)
    return {
      attributes: { class: 'layout layout-grid' },
      ...cells({
        style: `--layout-columns:${template}`,
        'data-columns': count > 2 ? 'many' : String(count),
        'data-gap': pick(options, 'gap', GAPS),
        'data-align': pick(options, 'align', ALIGNS),
      }),
    }
  },
}

const stack: BlockOf = {
  options: ['direction', 'gap', 'align', 'justify', 'wrap'],
  part: {
    name: 'item',
    options: ['grow'],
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
  part: {
    name: 'step',
    options: ['title', 'done'],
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
  part: {
    name: 'panel',
    options: ['title', 'open'],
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
  part: {
    name: 'tab',
    options: ['title', 'open'],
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
  part: {
    name: 'slide',
    options: ['caption'],
    draw: ({ options }) => {
      const caption = options.caption?.trim()
      return {
        tag: 'figure',
        attributes: { class: 'layout-slide' },
        after:
          caption &&
          `<figcaption class="layout-caption" data-option="caption">${escapeHtml(caption)}</figcaption>`,
      }
    },
  },
  draw: ({ options }) => {
    const show = countOf(options.show)
    return {
      attributes: {
        class: 'layout layout-slider',
        'data-height': pick(options, 'height', HEIGHTS),
        'data-gap': pick(options, 'gap', GAPS),
      },
      ...cells({ style: show > 1 ? `--layout-show:${show}` : undefined }),
    }
  },
}

const spoiler: Titled = {
  options: ['open', 'state'],
  titleLine: true,
  draw: (node) => ({
    tag: 'details',
    attributes: {
      class: 'layout layout-spoiler',
      open: flag(
        isOn(node.options, 'open') ||
          node.options.state?.toLowerCase() === 'open',
      ),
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
