import { utf8FromBase64 } from './base64.ts'
import { parseGeoJSON, type ParsedGeoJSON } from './geojson.ts'
import type { GeojsonMap } from './geojson-map.ts'
import type { MapStyle } from './map-style.ts'
import { GEOJSON_MAP_CLASS } from './syntax.ts'

export const GEOJSON_MAP_FRAME_CLASS = 'geojson-map-frame'

type Drawable = Extract<ParsedGeoJSON, { ok: true }>

type FrameState =
  | { kind: 'waiting' }
  | { kind: 'importing' }
  | { kind: 'loading'; map: GeojsonMap }
  | { kind: 'drawn'; map: GeojsonMap }
  | { kind: 'failed' }
  | { kind: 'removed' }

type Frame = {
  el: HTMLElement
  source: string
  shape: Drawable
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
    if (previous.kind === 'waiting') frame.observer.disconnect()
    if (
      (previous.kind === 'loading' || previous.kind === 'drawn') &&
      !('map' in next && next.map === previous.map)
    )
      previous.map.remove()
    if (next.kind === 'drawn') frame.el.dataset.loaded = 'true'
    else delete frame.el.dataset.loaded
  }

  const draw = async (frame: Frame) => {
    const importing: FrameState = { kind: 'importing' }
    move(frame, importing)
    try {
      const { drawGeojsonMap } = await import('./geojson-map.ts')
      if (frame.state !== importing) return
      const loading: FrameState = {
        kind: 'loading',
        map: drawGeojsonMap(frame.el, {
          workerUrl,
          style,
          collection: frame.shape.collection,
          bounds: frame.shape.bounds,
          cooperativeGestures: true,
          onLoad: (map) => {
            if (frame.state === loading) move(frame, { kind: 'drawn', map })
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
    move(frame, { kind: 'failed' })
    const block = document.createElement('div')
    block.className = GEOJSON_MAP_CLASS
    const code = block
      .appendChild(document.createElement('pre'))
      .appendChild(document.createElement('code'))
    code.textContent = frame.source
    frame.el.replaceWith(block)
  }

  const open = (source: string, shape: Drawable): Frame => {
    const el = document.createElement('div')
    el.className = `${GEOJSON_MAP_FRAME_CLASS} not-prose`
    const frame: Frame = {
      el,
      source,
      shape,
      state: { kind: 'waiting' },
      observer: new IntersectionObserver(
        (entries) => {
          if (
            frame.state.kind === 'waiting' &&
            entries.some((entry) => entry.isIntersecting)
          )
            void draw(frame)
        },
        { rootMargin: '200px' },
      ),
    }
    frame.observer.observe(el)
    return frame
  }

  return {
    take(root) {
      const unclaimed = [...frames]
      frames = []
      for (const placeholder of root.querySelectorAll<HTMLElement>(
        `.${GEOJSON_MAP_CLASS}[data-content]`,
      )) {
        const source = decode(placeholder.dataset.content ?? '')
        const index = unclaimed.findIndex((frame) => frame.source === source)
        if (index !== -1) {
          const [kept] = unclaimed.splice(index, 1)
          frames.push(kept)
          if (kept.state.kind !== 'failed') placeholder.replaceWith(kept.el)
          continue
        }
        const shape = parseGeoJSON(source)
        if (!shape.ok) continue
        const frame = open(source, shape)
        placeholder.replaceWith(frame.el)
        frames.push(frame)
      }
      for (const frame of unclaimed) move(frame, { kind: 'removed' })
    },
    restyle(next) {
      style = next
      for (const frame of frames)
        if (
          frame.state.kind === 'importing' ||
          frame.state.kind === 'loading' ||
          frame.state.kind === 'drawn'
        )
          void draw(frame)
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
