import { sharedSyntax } from './markdown.ts'
import { proseIn, type ProseSegment } from './prose.ts'

export { isEscaped, type ProseSegment } from './prose.ts'

/**
 * The text of `source` outside code and math blocks and code spans, line by
 * line, as the renderer reads it.
 */
export function proseSegments(source: string): ProseSegment[] {
  return proseIn(source.split('\n'), sharedSyntax())
}
