export type Delimiter = ',' | '\t'

type State =
  | 'lineStart'
  | 'fieldStart'
  | 'unquoted'
  | 'quoted'
  | 'quoteInQuoted'

type Token = 'quote' | 'delimiter' | 'newline' | 'text'

type Action = 'keep' | 'skip' | 'endField' | 'endRow'

const TRANSITIONS: Record<State, Record<Token, [State, Action]>> = {
  lineStart: {
    quote: ['quoted', 'skip'],
    delimiter: ['fieldStart', 'endField'],
    newline: ['lineStart', 'skip'],
    text: ['unquoted', 'keep'],
  },
  fieldStart: {
    quote: ['quoted', 'skip'],
    delimiter: ['fieldStart', 'endField'],
    newline: ['lineStart', 'endRow'],
    text: ['unquoted', 'keep'],
  },
  unquoted: {
    quote: ['unquoted', 'keep'],
    delimiter: ['fieldStart', 'endField'],
    newline: ['lineStart', 'endRow'],
    text: ['unquoted', 'keep'],
  },
  quoted: {
    quote: ['quoteInQuoted', 'skip'],
    delimiter: ['quoted', 'keep'],
    newline: ['quoted', 'keep'],
    text: ['quoted', 'keep'],
  },
  quoteInQuoted: {
    quote: ['quoted', 'keep'],
    delimiter: ['fieldStart', 'endField'],
    newline: ['lineStart', 'endRow'],
    text: ['unquoted', 'keep'],
  },
}

const LEXEMES: Record<Delimiter, RegExp> = {
  ',': /"|,|\r\n?|\n|[^",\r\n]+/g,
  '\t': /"|\t|\r\n?|\n|[^"\t\r\n]+/g,
}

function tokenOf(lexeme: string, delimiter: Delimiter): Token {
  if (lexeme === '"') return 'quote'
  if (lexeme === delimiter) return 'delimiter'
  if (lexeme[0] === '\r' || lexeme[0] === '\n') return 'newline'
  return 'text'
}

export function parseDelimited(text: string, delimiter: Delimiter): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let state: State = 'lineStart'

  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  for (const [lexeme] of body.matchAll(LEXEMES[delimiter])) {
    const token = tokenOf(lexeme, delimiter)
    const action = TRANSITIONS[state][token][1]
    if (action === 'keep') field += lexeme
    if (action === 'endField' || action === 'endRow') {
      row.push(field)
      field = ''
    }
    if (action === 'endRow') {
      rows.push(row)
      row = []
    }
    state = TRANSITIONS[state][token][0]
  }

  if (state !== 'lineStart') rows.push([...row, field])
  return rows
}
