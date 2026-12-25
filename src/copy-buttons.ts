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
 * Makes the copy button on each code block under `root` copy the block's code,
 * and each `button[data-copy]` copy its `data-copy` text.
 * One listener on `root` serves blocks rendered into it later too, so call it
 * once per container, not after each render. Returns a function that stops it.
 */
export function copyButtons(
  root: ParentNode & EventTarget = document,
  { copiedLabel = 'Copied', duration = 2000, onError }: CopyButtonOptions = {},
): () => void {
  const controller = new AbortController()
  const { signal } = controller
  const onClick = async (event: Event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>(
            `.${COPY_BUTTON_CLASS}, button[data-copy]`,
          )
        : null
    if (!button || !root.contains(button)) return
    const text =
      button.dataset.copy ??
      (button.parentElement?.querySelector('code')?.textContent ?? '').replace(
        /\n$/,
        '',
      )
    try {
      await navigator.clipboard.writeText(text)
    } catch (error) {
      if (!signal.aborted) onError?.(error)
      return
    }
    if (!signal.aborted) showCheck(button, copiedLabel, duration)
  }
  root.addEventListener('click', onClick, { signal })
  return () => controller.abort()
}

type Check = { label: string | null; timer: ReturnType<typeof setTimeout> }

const checks = new WeakMap<HTMLElement, Check>()

function showCheck(button: HTMLElement, copiedLabel: string, duration: number) {
  const shown = checks.get(button)
  clearTimeout(shown?.timer)
  const label = shown ? shown.label : button.getAttribute('aria-label')
  checks.set(button, {
    label,
    timer: setTimeout(() => {
      checks.delete(button)
      delete button.dataset.copied
      if (label === null) button.removeAttribute('aria-label')
      else button.setAttribute('aria-label', label)
    }, duration),
  })
  button.dataset.copied = ''
  button.setAttribute('aria-label', copiedLabel)
}
