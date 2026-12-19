import { expect, test } from 'vitest'
import { base64FromUtf8, utf8FromBase64 } from './base64.ts'
import { renderToHtml } from './parser.ts'

test('base64 holds any text, which btoa rejects', () => {
  const text = 'graph TD; 渡し舟 --> 🚢'
  expect(() => btoa(text)).toThrow()
  expect(utf8FromBase64(base64FromUtf8(text))).toBe(text)
})

test('base64 keeps a byte order mark at the start of the text', () => {
  for (const text of ['\ufeff', '\ufeffgraph TD; A --> B'])
    expect(utf8FromBase64(base64FromUtf8(text))).toBe(text)
})

test('a placeholder decodes back to the fence it came from', async () => {
  const html = await renderToHtml('```mermaid\ngraph TD; 渡し舟 --> 港\n```')
  const encoded = html.match(/data-content="([^"]*)"/)![1]!
  expect(utf8FromBase64(encoded)).toBe('graph TD; 渡し舟 --> 港')
})
