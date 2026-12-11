import { useEffect, useState } from 'react'
import {
  ActionIcon,
  Badge,
  Box,
  CopyButton,
  Group,
  Loader,
  ScrollArea,
  SegmentedControl,
  Select,
  Text,
  Tooltip,
} from '@mantine/core'
import { Markdown } from './Markdown'
import { fileNameOf, isMarkdown, type Note } from '../lib/notes'

type View = 'preview' | 'source'

export function NotePanel({
  note,
  versions,
  onSelect,
  onClose,
}: {
  note: Note
  /** 同じタイトルのノート（古い順） */
  versions: Note[]
  onSelect: (key: string) => void
  onClose: () => void
}) {
  const previewable = isMarkdown(note.lang) || note.lang === 'html'
  const [view, setView] = useState<View>('preview')
  useEffect(() => {
    setView('preview')
  }, [note.lang])
  const showPreview = previewable && view === 'preview'

  const download = () => {
    const blob = new Blob([note.content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileNameOf(note)
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Box className="note-panel">
      <Group className="note-head" justify="space-between" wrap="wrap" gap="xs">
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0, flex: '1 1 160px' }}>
          <Text fw={600} truncate="end" style={{ minWidth: 0 }}>
            {note.title}
          </Text>
          <Badge variant="light" color="gray" tt="none" size="sm">
            {note.lang}
          </Badge>
          {note.open && <Loader size={14} type="dots" />}
        </Group>
        <Group gap={4} wrap="nowrap" ml="auto">
          {versions.length > 1 && (
            <Select
              size="xs"
              w={88}
              allowDeselect={false}
              value={note.key}
              onChange={(v) => v && onSelect(v)}
              data={versions.map((v, i) => ({ value: v.key, label: `版 ${i + 1}` }))}
              aria-label="版を選ぶ"
            />
          )}
          {previewable && (
            <SegmentedControl
              size="xs"
              value={view}
              onChange={(v) => setView(v as View)}
              data={[
                { value: 'preview', label: '表示' },
                { value: 'source', label: 'ソース' },
              ]}
            />
          )}
          <CopyButton value={note.content}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? 'コピーしました' : 'コピー'}>
                <ActionIcon variant="subtle" color="gray" onClick={copy} aria-label="コピー">
                  {copied ? '✓' : '⧉'}
                </ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
          <Tooltip label="ダウンロード">
            <ActionIcon variant="subtle" color="gray" onClick={download} aria-label="ダウンロード">
              ↓
            </ActionIcon>
          </Tooltip>
          <Tooltip label="閉じる">
            <ActionIcon variant="subtle" color="gray" onClick={onClose} aria-label="閉じる">
              ✕
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
      {showPreview && note.lang === 'html' ? (
        <iframe
          title={note.title}
          className="note-frame"
          sandbox="allow-scripts"
          srcDoc={note.content}
        />
      ) : (
        <ScrollArea className="note-body" type="auto">
          {showPreview ? (
            <Box px="xl" py="lg">
              <Markdown text={note.content} />
            </Box>
          ) : (
            <pre className="note-code">
              <code>{note.content}</code>
            </pre>
          )}
        </ScrollArea>
      )}
    </Box>
  )
}
