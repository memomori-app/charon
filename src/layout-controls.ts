/** What a layout tells the page when a reader shows another part of it. */
export const LAYOUT_CHANGE = 'layoutchange'

export type LayoutChange = CustomEvent<{ part: HTMLElement }>

export type LayoutControls = {
  /** Sets up what was rendered since, as it was before a new render. */
  take(): void
  /** Forgets what the reader opened, for another note in the same place. */
  reset(): void
  stop(): void
}

const MAX_DOTS = 12

let ids = 0

const childrenOf = (el: Element | null, selector: string) =>
  [...(el?.children ?? [])].filter((child): child is HTMLElement =>
    child.matches(selector),
  )

const tabsOf = (tabs: Element) => childrenOf(tabs, '.layout-tab')

const cellsOf = (slider: Element) =>
  childrenOf(slider, '.layout-cells')[0] ?? null

const slidesOf = (slider: Element) => childrenOf(cellsOf(slider), '*')

const announce = (layout: Element, part: HTMLElement) =>
  layout.dispatchEvent(
    new CustomEvent(LAYOUT_CHANGE, { bubbles: true, detail: { part } }),
  )

function button(attributes: Record<string, string>): HTMLButtonElement {
  const el = document.createElement('button')
  el.type = 'button'
  for (const [name, value] of Object.entries(attributes))
    el.setAttribute(name, value)
  return el
}

function selectTab(tabs: Element, index: number): HTMLElement | undefined {
  const panels = tabsOf(tabs)
  const buttons = tabs.querySelectorAll<HTMLElement>(
    ':scope > .layout-tab-list > button',
  )
  panels.forEach((panel, i) => {
    if (i === index) panel.removeAttribute('hidden')
    else panel.setAttribute('hidden', 'until-found')
    buttons[i]?.setAttribute('aria-selected', String(i === index))
    buttons[i]?.setAttribute('tabindex', i === index ? '0' : '-1')
  })
  const list = buttons[index]?.parentElement
  if (list && list.scrollWidth > list.clientWidth)
    list.scrollLeft =
      buttons[index]!.offsetLeft - list.offsetLeft - list.clientWidth / 3
  return panels[index]
}

function setUpTabs(
  tabs: HTMLElement,
  open: number | undefined,
  onOpen: (index: number) => void,
) {
  const panels = tabsOf(tabs)
  if (!panels.length) return
  const list = document.createElement('div')
  list.className = 'layout-tab-list'
  list.setAttribute('role', 'tablist')
  const show = (index: number) => {
    onOpen(index)
    announce(tabs, selectTab(tabs, index)!)
  }
  panels.forEach((panel, i) => {
    const id = `layout-tab-${++ids}`
    panel.id ||= `${id}-panel`
    panel.setAttribute('role', 'tabpanel')
    panel.setAttribute('aria-labelledby', id)
    panel.addEventListener('beforematch', () => show(i))
    const tab = button({ role: 'tab', id, 'aria-controls': panel.id })
    tab.textContent =
      childrenOf(panel, '.layout-title')[0]?.textContent?.trim() ?? ''
    tab.addEventListener('click', () => show(i))
    list.append(tab)
  })
  list.addEventListener('keydown', (event) => {
    const { target, key } = event
    const at = [...list.children].indexOf(target as Element)
    if (at < 0) return
    const last = panels.length - 1
    const next = {
      ArrowRight: at === last ? 0 : at + 1,
      ArrowLeft: at === 0 ? last : at - 1,
      Home: 0,
      End: last,
    }[key]
    if (next === undefined) return
    event.preventDefault()
    show(next)
    ;(list.children[next] as HTMLElement).focus()
  })
  tabs.prepend(list)
  tabs.dataset.ready = ''
  tabMemory.set(tabs, onOpen)
  const marked = panels.findIndex((panel) => 'open' in panel.dataset)
  selectTab(tabs, Math.min(open ?? Math.max(marked, 0), panels.length - 1))
}

/** How far `slide` starts from the left edge of `cells`. */
const offsetOf = (cells: Element, slide: Element) =>
  slide.getBoundingClientRect().left - cells.getBoundingClientRect().left

/**
 * Where a slider can stop: at the start of each slide, until the last ones are
 * all in view. So there are fewer stops than slides when it shows several.
 */
function stopsOf(cells: Element, slides: readonly Element[]): number[] {
  const end = cells.scrollWidth - cells.clientWidth
  const starts = slides.map((it) => cells.scrollLeft + offsetOf(cells, it))
  return [...starts.filter((start) => start < end - 1), end]
}

function nearest(stops: readonly number[], left: number): number {
  const away = stops.map((stop) => Math.abs(stop - left))
  return away.indexOf(Math.min(...away))
}

function showSlide(slider: Element, index: number) {
  const cells = cellsOf(slider)
  const slide = slidesOf(slider)[index]
  if (!cells || !slide) return
  cells.scrollTo({
    left: cells.scrollLeft + offsetOf(cells, slide),
    behavior: 'instant',
  })
}

function setUpSlider(
  slider: HTMLElement,
  open: number | undefined,
  onOpen: (index: number) => void,
  observer: ResizeObserver,
) {
  const cells = cellsOf(slider)
  const slides = slidesOf(slider)
  if (!cells || !slides.length) return
  const controls = document.createElement('div')
  controls.className = 'layout-slider-controls'
  const previous = button({ 'data-step': '-1', 'aria-label': 'Previous slide' })
  const next = button({ 'data-step': '1', 'aria-label': 'Next slide' })
  const dots = slides.map((_, i) =>
    button({ 'data-slide': String(i), 'aria-label': `Slide ${i + 1}` }),
  )
  const count = document.createElement('span')
  controls.append(
    previous,
    ...(slides.length > MAX_DOTS ? [count] : dots),
    next,
  )
  let at = 0
  /** Where a smooth scroll is going, so quick clicks each move one slide. */
  let goal: number | undefined
  const update = () => {
    const { scrollLeft } = cells
    const stops = stopsOf(cells, slides)
    const end = stops.at(-1)!
    controls.hidden = end <= 1
    at = nearest(stops, scrollLeft)
    previous.disabled = scrollLeft <= 1
    next.disabled = scrollLeft >= end - 1
    count.textContent = `${at + 1} / ${stops.length}`
    dots.forEach((dot, i) => {
      dot.hidden = i >= stops.length
      dot.setAttribute('aria-current', String(i === at))
    })
  }
  controls.addEventListener('click', ({ target }) => {
    const { step, slide } = (target as HTMLElement).dataset
    if (!step && !slide) return
    const stops = stopsOf(cells, slides)
    const from = goal ?? cells.scrollLeft
    const left = slide
      ? stops[Number(slide)]
      : step === '1'
        ? stops.find((stop) => stop > from + 1)
        : stops.filter((stop) => stop < from - 1).at(-1)
    if (left === undefined) return
    goal = left
    cells.scrollTo({ left: goal })
  })
  let settle: ReturnType<typeof setTimeout> | undefined
  let settled = open ?? 0
  cells.addEventListener('scroll', () => {
    update()
    clearTimeout(settle)
    settle = setTimeout(() => {
      goal = undefined
      if (at === settled) return
      settled = at
      onOpen(at)
      announce(slider, slides[at]!)
    }, 120)
  })
  cells.tabIndex = 0
  cells.setAttribute('role', 'group')
  cells.setAttribute('aria-label', 'Slides')
  slider.append(controls)
  slider.dataset.ready = ''
  if (open) showSlide(slider, open)
  sizes.set(cells, update)
  observer.observe(cells)
  update()
}

const sizes = new WeakMap<Element, () => void>()

const tabMemory = new WeakMap<Element, (index: number) => void>()

/** Opens every tab and accordion panel around `el`, and slides to it. */
export function revealInLayouts(el: Element): void {
  for (
    let part = el.closest<HTMLElement>('.layout-tab, .layout-slide, details');
    part;
    part =
      part.parentElement?.closest<HTMLElement>(
        '.layout-tab, .layout-slide, details',
      ) ?? null
  ) {
    if (part instanceof HTMLDetailsElement) {
      part.open = true
      continue
    }
    const layout = part.closest('.layout')
    if (!layout) continue
    if (part.matches('.layout-tab')) {
      const index = tabsOf(layout).indexOf(part)
      if (part.hasAttribute('hidden')) {
        tabMemory.get(layout)?.(index)
        selectTab(layout, index)
      }
    } else showSlide(layout, slidesOf(layout).indexOf(part))
  }
}

/**
 * Makes the tabs and sliders under `root` work, and keeps the parts a reader
 * opened across renders: call `take` after each one. Without it, tabs show one
 * below the other and a slider scrolls.
 */
export function layoutControls(
  root: ParentNode & EventTarget = document,
): LayoutControls {
  const controller = new AbortController()
  const observer = new ResizeObserver((entries) => {
    for (const { target } of entries) sizes.get(target)?.()
  })
  const opened = new Map<string, number>()

  function setUp(
    kind: string,
    set: (el: HTMLElement, open: number | undefined, key: string) => void,
  ) {
    root.querySelectorAll<HTMLElement>(`.layout-${kind}`).forEach((el, i) => {
      const key = `${kind} ${i}`
      if (!('ready' in el.dataset)) set(el, opened.get(key), key)
    })
  }

  const foldsUnder = () => [
    ...root.querySelectorAll<HTMLDetailsElement>(
      'details:is(.layout-panel, .layout-spoiler)',
    ),
  ]

  function take() {
    setUp('tabs', (el, open, key) =>
      setUpTabs(el, open, (index) => opened.set(key, index)),
    )
    setUp('slider', (el, open, key) =>
      setUpSlider(el, open, (index) => opened.set(key, index), observer),
    )
    foldsUnder().forEach((item, i) => {
      const open = opened.get(`item ${i}`)
      if (open !== undefined && !('ready' in item.dataset))
        item.open = open === 1
      item.dataset.ready = ''
    })
  }

  root.addEventListener(
    'toggle',
    ({ target }) => {
      if (!(target instanceof HTMLDetailsElement)) return
      const at = foldsUnder().indexOf(target)
      if (at >= 0) opened.set(`item ${at}`, target.open ? 1 : 0)
    },
    { capture: true, signal: controller.signal },
  )
  take()

  return {
    take,
    reset: () => opened.clear(),
    stop() {
      controller.abort()
      observer.disconnect()
    },
  }
}
