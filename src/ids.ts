export function uniqueIds(): {
  unique: (id: string) => string
  take: (id: string) => void
} {
  const used = new Set<string>()
  const next = new Map<string, number>()
  return {
    take: (id) => void used.add(id),
    unique: (id) => {
      let unique = id
      if (used.has(id)) {
        let i = next.get(id) ?? 1
        while (used.has(`${id}-${i}`)) i++
        next.set(id, i + 1)
        unique = `${id}-${i}`
      }
      used.add(unique)
      return unique
    },
  }
}

/** The ids of one page, shared by every note rendered into it. */
export type IdScope = {
  /** `id`, or `id-1` and so on when the page has it already. */
  unique: (id: string) => string
  /** Marks every id in `html` as used. */
  takeFrom: (html: string) => void
  /** Sets one note's footnotes apart from another's; none for the first. */
  footnotes: () => string | undefined
}

export function idScope(): IdScope {
  const { unique, take } = uniqueIds()
  let notes = 0
  return {
    unique,
    takeFrom: (html) => {
      for (const [, id] of html.matchAll(/\sid="([^"]*)"/g)) take(id!)
    },
    footnotes: () => (notes++ ? String(notes - 1) : undefined),
  }
}
