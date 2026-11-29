export const EXAMPLE_CLASS = 'charon-example'

const EXAMPLE_OPENER_RE = /^(`{3,})example$/
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const PLACEHOLDER_RE = /<!--charon-example-(\d+)-->/g

type ExampleFence = { start: number; end: number; fence: string }

function closes(line: string, fence: string): boolean {
  const match = line.match(FENCE_RE)
  return (
    !!match &&
    match[1]![0] === fence[0] &&
    match[1]!.length >= fence.length &&
    match[2]!.trim() === ''
  )
}

export function findExamples(lines: readonly string[]): ExampleFence[] {
  const found: ExampleFence[] = []
  for (let i = 0; i < lines.length; i++) {
    const example = lines[i]!.match(EXAMPLE_OPENER_RE)
    const end = example ? lines.indexOf(example[1]!, i + 1) : -1
    if (example && end > i) {
      found.push({ start: i, end, fence: example[1]! })
      i = end
      continue
    }
    const fence = lines[i]!.match(FENCE_RE)?.[1]
    if (!fence) continue
    while (++i < lines.length && !closes(lines[i]!, fence));
  }
  return found
}

export function extractExamples(markdown: string): {
  markdown: string
  examples: string[]
} {
  const lines = markdown.split('\n')
  const examples: string[] = []
  const kept: string[] = []
  let from = 0
  for (const { start, end } of findExamples(lines)) {
    kept.push(...lines.slice(from, start))
    kept.push(`<!--charon-example-${examples.length}-->`)
    examples.push(lines.slice(start + 1, end).join('\n'))
    from = end + 1
  }
  kept.push(...lines.slice(from))
  return { markdown: kept.join('\n'), examples }
}

export function exampleSource(example: string): string {
  const longest = Math.max(
    2,
    ...[...example.matchAll(/`+/g)].map((run) => run[0].length),
  )
  const fence = '`'.repeat(longest + 1)
  return `${fence}md\n${example}\n${fence}`
}

export function exampleFrame(source: string, output: string): string {
  return [
    `<div class="${EXAMPLE_CLASS}">`,
    `<div class="charon ${EXAMPLE_CLASS}-source">${source}</div>`,
    `<div class="charon ${EXAMPLE_CLASS}-output">${output}</div>`,
    '</div>',
  ].join('')
}

export function insertExamples(
  html: string,
  fill: (index: number) => string,
): string {
  return html.replace(PLACEHOLDER_RE, (_, index: string) => fill(Number(index)))
}
