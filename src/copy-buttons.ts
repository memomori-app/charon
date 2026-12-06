import { COPY_BUTTON_CLASS } from './syntax.ts'

export type CopyButtonOptions = {
  /** The button's accessible name while it shows the check; default: Copied. */
  copiedLabel?: string
  /** How long the check shows, in milliseconds; default: 2000. */
  duration?: number
  /** Called when the browser refuses to copy, such as without permission. */
  onError?: (error: unknown) => void
}

/**
 * Makes the copy button on each code block under `root` copy the block's code.
 * One listener on `root` serves blocks rendered into it later too, so call it
 * once per container, not after each render. Returns a function that stops it.
 */
export function copyButtons(
  root: ParentNode & EventTarget = document,
  { copiedLabel = 'Copied', duration = 2000, onError }: CopyButtonOptions = {},
): () => void {
  const labels = new WeakMap<HTMLElement, string>()
  const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()
  const onClick = async (event: Event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>(`.${COPY_BUTTON_CLASS}`)
        : null
    if (!button || !root.contains(button)) return
    const code = button.parentElement?.querySelector('code')?.textContent ?? ''
    try {
      await navigator.clipboard.writeText(code.replace(/\n$/, ''))
    } catch (error) {
      onError?.(error)
      return
    }
    if (!labels.has(button))
      labels.set(button, button.getAttribute('aria-label') ?? '')
    button.dataset.copied = ''
    button.setAttribute('aria-label', copiedLabel)
    clearTimeout(timers.get(button))
    timers.set(
      button,
      setTimeout(() => {
        delete button.dataset.copied
        button.setAttribute('aria-label', labels.get(button)!)
      }, duration),
    )
  }
  root.addEventListener('click', onClick)
  return () => root.removeEventListener('click', onClick)
}
