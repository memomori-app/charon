import { parseGeoJSON, type ParsedGeoJSON } from './geojson.ts'
import type { GeojsonMap } from './geojson-map.ts'
import type { MapStyle } from './map-style.ts'
import { GEOJSON_MAP_CLASS } from './syntax.ts'

export const GEOJSON_MAP_FRAME_CLASS = 'geojson-map-frame'

type Drawable = Extract<ParsedGeoJSON, { ok: true }>

type Frame = {
  el: HTMLElement
  content: string
  shape: Drawable
  near: boolean
  failed: boolean
  gone: boolean
  drawing: number
  map?: GeojsonMap
  observer: IntersectionObserver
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
  let frames: (Frame | undefined)[] = []

  const draw = async (frame: Frame) => {
    const drawing = ++frame.drawing
    const stale = () => frame.gone || frame.drawing !== drawing
    frame.map?.remove()
    frame.map = undefined
    delete frame.el.dataset.loaded
    const drawn = frame.shape
    try {
      const { drawGeojsonMap, setGeojson } = await import('./geojson-map.ts')
      if (stale()) return
      frame.map = drawGeojsonMap(frame.el, {
        workerUrl,
        style,
        collection: drawn.collection,
        bounds: drawn.bounds,
        cooperativeGestures: true,
        onLoad: (map) => {
          if (frame.shape !== drawn) setGeojson(map, frame.shape.collection)
          frame.el.dataset.loaded = 'true'
        },
        onStyleError: () => fail(frame),
      })
    } catch {
      if (!stale()) fail(frame)
    }
  }

  const fail = (frame: Frame) => {
    if (frame.failed) return
    frame.failed = true
    drop(frame)
    const source = document.createElement('div')
    source.className = GEOJSON_MAP_CLASS
    const code = source
      .appendChild(document.createElement('pre'))
      .appendChild(document.createElement('code'))
    code.textContent = frame.content
    frame.el.replaceWith(source)
  }

  const drop = (frame: Frame) => {
    frame.gone = true
    frame.observer.disconnect()
    frame.map?.remove()
    frame.map = undefined
  }

  const open = (content: string, shape: Drawable): Frame => {
    const el = document.createElement('div')
    el.className = `${GEOJSON_MAP_FRAME_CLASS} not-prose`
    const frame: Frame = {
      el,
      content,
      shape,
      near: false,
      failed: false,
      gone: false,
      drawing: 0,
      observer: new IntersectionObserver(
        (entries) => {
          if (frame.near || !entries.some((entry) => entry.isIntersecting))
            return
          frame.near = true
          frame.observer.disconnect()
          void draw(frame)
        },
        { rootMargin: '200px' },
      ),
    }
    frame.observer.observe(el)
    return frame
  }

  const update = (frame: Frame, content: string) => {
    if (content === frame.content) return
    const shape = parseGeoJSON(content)
    if (!shape.ok) return
    frame.content = content
    frame.shape = shape
    if (frame.el.dataset.loaded && frame.map)
      void import('./geojson-map.ts').then(({ setGeojson }) => {
        if (frame.map && frame.shape === shape)
          setGeojson(frame.map, shape.collection)
      })
  }

  return {
    take(root) {
      const previous = frames
      const placeholders = [
        ...root.querySelectorAll<HTMLElement>(
          `.${GEOJSON_MAP_CLASS}[data-content]`,
        ),
      ]
      frames = placeholders.map((placeholder, index) => {
        const content = decode(placeholder.dataset.content ?? '')
        const kept = previous[index]
        if (kept?.failed) return kept
        if (kept) {
          update(kept, content)
          placeholder.replaceWith(kept.el)
          return kept
        }
        const shape = parseGeoJSON(content)
        if (!shape.ok) return undefined
        const frame = open(content, shape)
        placeholder.replaceWith(frame.el)
        return frame
      })
      for (const frame of previous.slice(placeholders.length))
        if (frame) drop(frame)
    },
    restyle(next) {
      style = next
      for (const frame of frames)
        if (frame?.near && !frame.failed) void draw(frame)
    },
    remove() {
      for (const frame of frames) if (frame) drop(frame)
      frames = []
    },
  }
}

function decode(encoded: string): string {
  try {
    return new TextDecoder().decode(
      Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)),
    )
  } catch {
    return ''
  }
}
