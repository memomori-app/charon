import { parse } from 'yaml'
import { CharonError } from './errors.ts'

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

/**
 * The fields of the frontmatter, when it is a YAML mapping; none without
 * frontmatter. YAML that does not parse throws a CharonError.
 */
export function frontmatterFields(source: string): Record<string, unknown> {
  const frontmatter = parseFrontmatter(source)
  if (!frontmatter) return {}
  let parsed: unknown
  try {
    parsed = parse(frontmatter.raw)
  } catch (error) {
    throw new CharonError(`bad frontmatter: ${(error as Error).message}`, {
      cause: error,
    })
  }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {}
}

/** A field as text: a string trimmed, or a number; nothing when empty. */
export function textField(value: unknown): string | undefined {
  if (typeof value === 'number') return String(value)
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}
