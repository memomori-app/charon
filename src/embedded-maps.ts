import { utf8FromBase64 } from './base64.ts'
import type { ParsedGeoJSON } from './geojson.ts'
import type { GeojsonMap } from './geojson-map.ts'
import { parseMap } from './map-source.ts'
import type { MapStyle } from './map-style.ts'
import { GEOJSON_MAP_CLASS } from './syntax.ts'

export const GEOJSON_MAP_FRAME_CLASS = 'geojson-map-frame'

const MAX_DRAWN = 6

type Drawable = Extract<ParsedGeoJSON, { ok: true }>

type FrameState =
  | { kind: 'waiting' }
  | { kind: 'importing' }
  | { kind: 'loading'; map: GeojsonMap; shape: Drawable }
  | { kind: 'drawn'; map: GeojsonMap }
  | { kind: 'failed'; fallback: HTMLElement }
  | { kind: 'removed' }

type Frame = {
  el: HTMLElement
  source: string
  shape: Drawable
  near: boolean
  leftAt: number
  observer: IntersectionObserver
  state: FrameState
}

export type EmbeddedMaps = {
  take: (root: ParentNode) => void
  restyle: (style: MapStyle) => void
  remove: () => void
}

export function embeddedMaps(
  initialStyle: MapStyle,
  { workerUrl }: { workerUrl: string },
): EmbeddedMaps {
  let style = initialStyle
  let frames: Frame[] = []

  const move = (frame: Frame, next: FrameState) => {
    const previous = frame.state
    frame.state = next
    if (next.kind === 'removed') frame.observer.disconnect()
    if (
      (previous.kind === 'loading' || previous.kind === 'drawn') &&
      !('map' in next && next.map === previous.map)
    )
      previous.map.remove()
    if (next.kind === 'drawn') frame.el.dataset.loaded = 'true'
    else delete frame.el.dataset.loaded
  }

  const makeRoom = () => {
    const drawn = frames.filter(
      ({ state }) => state.kind === 'loading' || state.kind === 'drawn',
    )
    const spare = Math.max(0, drawn.length - MAX_DRAWN + 1)
    const away = drawn
      .filter(({ near }) => !near)
      .sort((a, b) => a.leftAt - b.leftAt)
    for (const frame of away.slice(0, spare)) move(frame, { kind: 'waiting' })
  }

  const draw = async (frame: Frame) => {
    const importing: FrameState = { kind: 'importing' }
    move(frame, importing)
    try {
      const { drawGeojsonMap } = await import('./geojson-map.ts')
      if (frame.state !== importing) return
      makeRoom()
      const shape = frame.shape
      const loading: FrameState = {
        kind: 'loading',
        shape,
        map: drawGeojsonMap(frame.el, {
          workerUrl,
          style,
          collection: shape.collection,
          bounds: shape.bounds,
          facts: shape.facts,
          cooperativeGestures: true,
          onLoad: (map) => {
            if (frame.state !== loading) return
            move(frame, { kind: 'drawn', map })
            if (frame.shape !== shape) void show(frame, map, frame.shape)
          },
          onStyleError: () => {
            if (frame.state === loading) fail(frame)
          },
        }),
      }
      move(frame, loading)
    } catch {
      if (frame.state === importing) fail(frame)
    }
  }

  const fail = (frame: Frame) => {
    const fallback = document.createElement('div')
    fallback.className = GEOJSON_MAP_CLASS
    const code = fallback
      .appendChild(document.createElement('pre'))
      .appendChild(document.createElement('code'))
    code.textContent = frame.source
    move(frame, { kind: 'failed', fallback })
    frame.el.replaceWith(fallback)
  }

  const retry = (frame: Frame, fallback: HTMLElement) => {
    if (!fallback.isConnected) return
    fallback.replaceWith(frame.el)
    void draw(frame)
  }

  const show = async (frame: Frame, map: GeojsonMap, shape: Drawable) => {
    const { fitGeojson, setGeojson } = await import('./geojson-map.ts')
    if (
      frame.state.kind !== 'drawn' ||
      frame.state.map !== map ||
      frame.shape !== shape
    )
      return
    setGeojson(map, shape.collection, shape.facts)
    fitGeojson(map, shape.bounds)
  }

  const edit = (frame: Frame, source: string) => {
    frame.source = source
    const shape = parseMap(source)
    if (!shape.ok) return
    frame.shape = shape
    if (frame.state.kind === 'drawn') void show(frame, frame.state.map, shape)
  }

  const reuse = (old: Frame | undefined, source: string) => {
    if (old && old.state.kind !== 'failed') {
      edit(old, source)
      return old
    }
    if (old) move(old, { kind: 'removed' })
    const shape = parseMap(source)
    return shape.ok ? open(source, shape) : undefined
  }

  const open = (source: string, shape: Drawable): Frame => {
    const el = document.createElement('div')
    el.className = `${GEOJSON_MAP_FRAME_CLASS} not-prose`
    const frame: Frame = {
      el,
      source,
      shape,
      near: false,
      leftAt: 0,
      state: { kind: 'waiting' },
      observer: new IntersectionObserver(
        (entries) => {
          const { isIntersecting, time } = entries.at(-1)!
          frame.near = isIntersecting
          if (!isIntersecting) frame.leftAt = time
          if (frame.near && frame.state.kind === 'waiting') void draw(frame)
        },
        { rootMargin: '200px' },
      ),
    }
    frame.observer.observe(el)
    return frame
  }

  return {
    take(root) {
      const placeholders = [
        ...root.querySelectorAll<HTMLElement>(
          `.${GEOJSON_MAP_CLASS}[data-content]`,
        ),
      ].map((el) => ({ el, source: decode(el.dataset.content ?? '') }))
      const unclaimed = [...frames]
      const same = placeholders.map(({ source }) => {
        const index = unclaimed.findIndex((frame) => frame.source === source)
        return index === -1 ? undefined : unclaimed.splice(index, 1)[0]
      })
      frames = []
      placeholders.forEach(({ el, source }, index) => {
        const frame = same[index] ?? reuse(unclaimed.shift(), source)
        if (!frame) return
        frames.push(frame)
        if (frame.state.kind === 'failed')
          move(frame, { kind: 'failed', fallback: el })
        else el.replaceWith(frame.el)
      })
      for (const frame of unclaimed) move(frame, { kind: 'removed' })
    },
    restyle(next) {
      style = next
      for (const frame of frames)
        if (frame.state.kind === 'failed') retry(frame, frame.state.fallback)
        else if (
          frame.state.kind === 'importing' ||
          frame.state.kind === 'loading' ||
          frame.state.kind === 'drawn'
        )
          if (frame.near) void draw(frame)
          else move(frame, { kind: 'waiting' })
    },
    remove() {
      for (const frame of frames) move(frame, { kind: 'removed' })
      frames = []
    },
  }
}

function decode(encoded: string): string {
  try {
    return utf8FromBase64(encoded)
  } catch {
    return ''
  }
}
