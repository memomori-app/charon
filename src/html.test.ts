import { describe, expect, test } from 'vitest'
import {
  elements,
  replaceEmptyElements,
  replaceNested,
  replaceOpeningTags,
} from './html.ts'

describe('html helpers skip comments and raw-text elements', () => {
  test('elements and replaceOpeningTags ignore HTML comments, script, style, and textarea', () => {
    const html = [
      '<!-- <h2 id="comment">Hidden</h2> <img src="a.png"> -->',
      '<script>const x = "<a href=\\"x.md\\">script</a>"</script>',
      '<style>/* <img src="b.png"> */</style>',
      '<textarea><a href="y.md">area</a></textarea>',
      '<h2 id="real">Real</h2>',
      '<a href="z.md">Real link</a>',
    ].join('\n')

    expect(elements(html, 'h[1-6]').map((el) => el.attributes.id)).toEqual([
      'real',
    ])

    const rewritten = replaceOpeningTags(html, 'a|img', (tag, attrs) =>
      tag === 'a' ? `<a href="${attrs.href}" data-seen="1">` : undefined,
    )
    expect(rewritten).toContain('<a href="z.md" data-seen="1">')
    expect(rewritten).toContain('<a href=\\"x.md\\">script</a>')
    expect(rewritten).toContain('<textarea><a href="y.md">area</a></textarea>')
    expect(rewritten).toContain('<!-- <h2 id="comment">Hidden</h2>')
  })

  test('replaceEmptyElements and replaceNested ignore comments', async () => {
    const html =
      '<!-- <div class="embed-container"></div> <span class="katex">x</span> -->' +
      '<div class="embed-container"></div>' +
      '<span class="katex"><span>y</span></span>'

    const filled = await replaceEmptyElements(
      html,
      'div',
      async () => '<p>ok</p>',
    )
    expect(filled).toBe(
      '<!-- <div class="embed-container"></div> <span class="katex">x</span> -->' +
        '<p>ok</p>' +
        '<span class="katex"><span>y</span></span>',
    )

    const nested = replaceNested(
      filled,
      'span',
      (attrs) => attrs.class === 'katex',
      ({ inner }) => inner,
    )
    expect(nested).toContain(
      '<!-- <div class="embed-container"></div> <span class="katex">x</span> -->',
    )
    expect(nested).toContain('<p>ok</p><span>y</span>')
  })
})
