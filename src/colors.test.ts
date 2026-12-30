import { expect, test } from 'vitest'
import charonCss from '../assets/css/charon.css?raw'

const context = document
  .createElement('canvas')
  .getContext('2d', { willReadFrequently: true })!

function luminance(color: string) {
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)
  const [red, green, blue] = [...context.getImageData(0, 0, 1, 1).data].map(
    (channel) => {
      const value = channel / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    },
  )
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
}

function contrast(scheme: string, text: string, background: string) {
  const probe = document.createElement('span')
  probe.style.colorScheme = scheme
  probe.style.color = `var(--charon-${text})`
  probe.style.backgroundColor = `var(--charon-${background})`
  document.body.append(probe)
  const style = getComputedStyle(probe)
  const [dark, light] = [
    luminance(style.color),
    luminance(style.backgroundColor),
  ].sort((a, b) => a - b)
  probe.remove()
  return (light! + 0.05) / (dark! + 0.05)
}

const names = [...charonCss.matchAll(/^\s+--charon-([a-z-]+):/gm)].map(
  ([, name]) => name!,
)
const onCode = names.filter(
  (name) => name.startsWith('code-') && !name.endsWith('background'),
)
const onPage = names.filter((name) => /^(callout-|wiki-|tag$)/.test(name))

const pairs = [
  ...onCode.map((name) => [name, 'code-background'] as const),
  ...onPage.map((name) => [name, 'background'] as const),
]

test.each(
  ['light', 'dark'].flatMap((scheme) =>
    pairs.map(([text, background]) => [scheme, text, background] as const),
  ),
)('in %s, %s text reads on %s', async (scheme, text, background) => {
  await import('../assets/css/charon.css')
  expect(contrast(scheme, text, background)).toBeGreaterThanOrEqual(4.5)
})
