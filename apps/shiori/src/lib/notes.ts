export type Note = {
  /** 会話内で一意。`<メッセージ番号>-<ノート番号>` */
  key: string
  title: string
  lang: string
  content: string
  /** 閉じタグがまだ来ていない（生成中） */
  open: boolean
}

export type Segment = { type: 'text'; text: string } | { type: 'note'; note: Note }

const OPEN_TAG = /<note\b([^>]*)>/g

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const m of raw.matchAll(/(\w+)\s*=\s*"([^"]*)"/g)) attrs[m[1]] = m[2]
  return attrs
}

function trimNewlines(s: string): string {
  return s.replace(/^\n+/, '').replace(/\n+$/, '')
}

/** 本文を通常テキストとノートに分ける。末尾の閉じていないノートも拾う */
export function splitNotes(text: string, messageIndex: number): Segment[] {
  const segments: Segment[] = []
  let cursor = 0
  let noteIndex = 0
  OPEN_TAG.lastIndex = 0
  for (;;) {
    OPEN_TAG.lastIndex = cursor
    const open = OPEN_TAG.exec(text)
    if (!open) break
    if (open.index > cursor) segments.push({ type: 'text', text: text.slice(cursor, open.index) })
    const attrs = parseAttrs(open[1] ?? '')
    const bodyStart = open.index + open[0].length
    const closeAt = text.indexOf('</note>', bodyStart)
    const isOpen = closeAt === -1
    const rawBody = isOpen ? text.slice(bodyStart) : text.slice(bodyStart, closeAt)
    segments.push({
      type: 'note',
      note: {
        key: `${messageIndex}-${noteIndex}`,
        title: attrs.title?.trim() || 'ノート',
        lang: (attrs.lang ?? 'markdown').trim().toLowerCase() || 'markdown',
        content: trimNewlines(isOpen ? rawBody.replace(/<\/?n?o?t?e?$/, '') : rawBody),
        open: isOpen,
      },
    })
    noteIndex += 1
    if (isOpen) return segments
    cursor = closeAt + '</note>'.length
  }
  let rest = text.slice(cursor)
  // ストリーミング中に開きタグが途中まで届いている場合は隠す
  rest = rest.replace(/<(n(o(t(e(\s[^>]*)?)?)?)?)?$/, '')
  if (rest) segments.push({ type: 'text', text: rest })
  return segments
}

export function notesOf(text: string, messageIndex: number): Note[] {
  return splitNotes(text, messageIndex).flatMap((s) => (s.type === 'note' ? [s.note] : []))
}

export function isMarkdown(lang: string): boolean {
  return lang === 'markdown' || lang === 'md' || lang === 'text'
}

const EXT: Record<string, string> = {
  markdown: 'md',
  md: 'md',
  text: 'txt',
  python: 'py',
  typescript: 'ts',
  javascript: 'js',
  tsx: 'tsx',
  jsx: 'jsx',
  html: 'html',
  css: 'css',
  json: 'json',
  bash: 'sh',
  shell: 'sh',
  sql: 'sql',
  go: 'go',
  rust: 'rs',
  java: 'java',
  ruby: 'rb',
  yaml: 'yaml',
}

export function fileNameOf(note: Note): string {
  const base = note.title.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 60) || 'note'
  return `${base}.${EXT[note.lang] ?? 'txt'}`
}
