declare module 'markdown-it-sub'
declare module 'markdown-it-sup'
declare module 'markdown-it-footnote'
declare module 'markdown-it-deflist'
declare module 'markdown-it-abbr'
declare module 'markdown-it-ins'
declare module 'markdown-it-mark'
declare module 'markdown-it-task-lists'
declare module 'markdown-it-attrs'
declare module 'markdown-it-emoji/lib/data/full.mjs' {
  const emojis: Record<string, string>
  export default emojis
}
declare module 'markdown-it-emoji/lib/data/shortcuts.mjs' {
  const shortcuts: Record<string, string | string[]>
  export default shortcuts
}
