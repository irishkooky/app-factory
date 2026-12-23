import { ActionIcon, Box, CopyButton, Group, Loader, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { Markdown } from './Markdown'
import { splitNotes, type Note } from '../lib/notes'
import type { ChatMessage } from '../lib/store'

function NoteCard({ note, active, onOpen }: { note: Note; active: boolean; onOpen: () => void }) {
  const lines = note.content ? note.content.split('\n').length : 0
  return (
    <UnstyledButton className={`note-card${active ? ' is-active' : ''}`} onClick={onOpen}>
      <span className="note-card-icon" aria-hidden>
        {note.lang === 'markdown' || note.lang === 'md' ? '¶' : '</>'}
      </span>
      <Box style={{ minWidth: 0, flex: 1 }}>
        <Text fw={600} size="sm" truncate="end">
          {note.title}
        </Text>
        <Text size="xs" c="dimmed">
          {note.open ? `書いています… ${lines}行` : `${note.lang}・${lines}行・クリックで開く`}
        </Text>
      </Box>
      {note.open && <Loader size={14} type="dots" />}
    </UnstyledButton>
  )
}

export function MessageView({
  message,
  index,
  streaming,
  activeNoteKey,
  onOpenNote,
}: {
  message: ChatMessage
  index: number
  streaming: boolean
  activeNoteKey: string | null
  onOpenNote: (key: string) => void
}) {
  if (message.role === 'user') {
    return (
      <Box className="msg-user">
        <Text style={{ whiteSpace: 'pre-wrap' }}>{message.content}</Text>
      </Box>
    )
  }

  const segments = splitNotes(message.content, index)
  const plain = segments
    .map((s) => (s.type === 'text' ? s.text : `［ノート: ${s.note.title}］`))
    .join('')
    .trim()

  return (
    <Box className="msg-assistant">
      {segments.length === 0 && streaming && <Loader size="sm" type="dots" />}
      {segments.map((s, i) =>
        s.type === 'text' ? (
          <Markdown key={i} text={s.text} />
        ) : (
          <NoteCard
            key={s.note.key}
            note={s.note}
            active={activeNoteKey === s.note.key}
            onOpen={() => onOpenNote(s.note.key)}
          />
        ),
      )}
      {!streaming && plain && (
        <Group gap={4} mt={4} className="msg-actions">
          <CopyButton value={plain}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? 'コピーしました' : '本文をコピー'}>
                <ActionIcon size="sm" variant="subtle" color="gray" onClick={copy} aria-label="本文をコピー">
                  {copied ? '✓' : '⧉'}
                </ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
        </Group>
      )}
    </Box>
  )
}
