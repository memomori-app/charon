/**
 * Text as base64 of its UTF-8 bytes, the way Charon fills `data-content`.
 * Unlike `btoa`, it takes any text, emoji and CJK included.
 */
export function base64FromUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** The text in base64 of UTF-8 bytes, such as a placeholder's `data-content`. */
export function utf8FromBase64(value: string): string {
  // ignoreBOM keeps a leading U+FEFF, which the text had before encoding.
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(
    Uint8Array.from(atob(value), (char) => char.charCodeAt(0)),
  )
}
