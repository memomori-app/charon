export type Frontmatter = {
  raw: string
  endLine: number
}

function isFence(line: string | undefined): boolean {
  return line?.replace(/\r$/, '') === '---'
}

export function parseFrontmatter(source: string): Frontmatter | null {
  if (!source.startsWith('---')) return null
  const lines = source.split('\n')
  if (!isFence(lines[0])) return null
  for (let i = 1; i < lines.length; i++) {
    if (isFence(lines[i])) {
      return { raw: lines.slice(1, i).join('\n'), endLine: i }
    }
  }
  return null
}

export function stripFrontmatter(source: string): string {
  const frontmatter = parseFrontmatter(source)
  if (!frontmatter) return source
  const lines = source.split('\n')
  for (let i = 0; i <= frontmatter.endLine; i++) lines[i] = ''
  return lines.join('\n')
}
