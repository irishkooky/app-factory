import { useEffect, useRef, useState } from 'react'
import {
  ActionIcon,
  Avatar,
  Box,
  CloseButton,
  FileButton,
  Group,
  Loader,
  Paper,
  Text,
  Textarea,
  UnstyledButton,
} from '@mantine/core'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { errorMessage } from '../lib/errors'
import { formatSize } from '../lib/format'
import { useWorkspace } from './WorkspaceContext'

const MAX_FILE_BYTES = 10 * 1024 * 1024
/** 入力中の通知を送り直す間隔（サーバー側の有効期限より短く） */
const TYPING_PING_MS = 3000

type Uploaded = { storageId: Id<'_storage'>; name: string; contentType?: string; size: number }
type Pending = { key: string; name: string; size: number; uploaded?: Uploaded; error?: string }

const SPECIAL = [
  { key: 'channel', label: '@channel', hint: 'このチャンネルの全員に通知' },
  { key: 'here', label: '@here', hint: '今いる人に通知' },
]

function draftKey(channelId: string, parentId?: string) {
  return `team-chat:draft:${channelId}:${parentId ?? ''}`
}

export function Composer({
  channelId,
  parentId,
  placeholder,
  onSent,
  autoFocus,
}: {
  channelId: Id<'channels'>
  parentId?: Id<'messages'>
  placeholder: string
  onSent?: () => void
  autoFocus?: boolean
}) {
  const { workspaceId, members, me } = useWorkspace()
  const send = useMutation(api.messages.send)
  const startTyping = useMutation(api.typing.start)
  const generateUploadUrl = useMutation(api.messages.generateUploadUrl)

  const [body, setBody] = useState(() => {
    if (typeof window === 'undefined') return ''
    return sessionStorage.getItem(draftKey(channelId, parentId)) ?? ''
  })
  const [files, setFiles] = useState<Pending[]>([])
  const [error, setError] = useState<string | null>(null)
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null)
  const [selected, setSelected] = useState(0)
  const ref = useRef<HTMLTextAreaElement>(null)
  const lastPing = useRef(0)

  // 下書きはチャンネル（スレッド）ごとにタブ内で残す
  useEffect(() => {
    const key = draftKey(channelId, parentId)
    if (body) sessionStorage.setItem(key, body)
    else sessionStorage.removeItem(key)
  }, [body, channelId, parentId])

  const candidates = mention
    ? [
        ...members
          .filter((m) => m.userId !== me && m.name.toLowerCase().includes(mention.query.toLowerCase()))
          .map((m) => ({ key: m.userId, label: `@${m.name}`, hint: '', imageUrl: m.imageUrl, name: m.name })),
        ...SPECIAL.filter((s) => s.key.startsWith(mention.query.toLowerCase())).map((s) => ({
          ...s,
          imageUrl: undefined,
          name: s.key,
        })),
      ].slice(0, 8)
    : []

  const updateMention = (value: string, caret: number) => {
    const before = value.slice(0, caret)
    const m = /(^|\s)@([^\s@]*)$/.exec(before)
    if (m) {
      setMention({ start: caret - m[2].length - 1, query: m[2] })
      setSelected(0)
    } else {
      setMention(null)
    }
  }

  const pickMention = (label: string) => {
    if (!mention) return
    const caret = ref.current?.selectionStart ?? body.length
    const next = `${body.slice(0, mention.start)}${label} ${body.slice(caret)}`
    setBody(next)
    setMention(null)
    const pos = mention.start + label.length + 1
    requestAnimationFrame(() => {
      ref.current?.focus()
      ref.current?.setSelectionRange(pos, pos)
    })
  }

  const upload = async (list: File[]) => {
    for (const file of list) {
      const key = `${file.name}-${file.size}-${Math.random()}`
      if (file.size > MAX_FILE_BYTES) {
        setFiles((f) => [...f, { key, name: file.name, size: file.size, error: '10MBを超えています' }])
        continue
      }
      setFiles((f) => [...f, { key, name: file.name, size: file.size }])
      try {
        const url = await generateUploadUrl({ workspaceId })
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        })
        if (!res.ok) throw new Error(`upload ${res.status}`)
        const { storageId } = (await res.json()) as { storageId: Id<'_storage'> }
        const uploaded: Uploaded = {
          storageId,
          name: file.name || 'image.png',
          contentType: file.type || undefined,
          size: file.size,
        }
        setFiles((f) => f.map((p) => (p.key === key ? { ...p, uploaded } : p)))
      } catch {
        setFiles((f) => f.map((p) => (p.key === key ? { ...p, error: 'アップロードに失敗しました' } : p)))
      }
    }
  }

  const uploading = files.some((f) => !f.uploaded && !f.error)
  const ready = files.flatMap((f) => (f.uploaded ? [f.uploaded] : []))
  const canSend = !uploading && (body.trim().length > 0 || ready.length > 0)

  const submit = async () => {
    if (!canSend) return
    const text = body
    const prevFiles = files
    setBody('')
    setFiles([])
    setError(null)
    setMention(null)
    onSent?.()
    try {
      await send({ channelId, parentId, body: text, attachments: ready.length > 0 ? ready : undefined })
    } catch (err) {
      setBody(text)
      setFiles(prevFiles)
      setError(errorMessage(err, '送信に失敗しました'))
    }
  }

  return (
    <Box p="md" pt={0} style={{ flexShrink: 0, position: 'relative' }}>
      {mention && candidates.length > 0 && (
        <Paper
          withBorder
          shadow="md"
          radius="md"
          p={4}
          style={{ position: 'absolute', bottom: '100%', left: 16, right: 16, zIndex: 10 }}
        >
          {candidates.map((c, i) => (
            <UnstyledButton
              key={c.key}
              w="100%"
              px="xs"
              py={6}
              style={{
                borderRadius: 6,
                background: i === selected ? 'var(--mantine-color-blue-light)' : undefined,
              }}
              onMouseDown={(e) => {
                e.preventDefault()
                pickMention(c.label)
              }}
            >
              <Group gap="xs" wrap="nowrap">
                <Avatar src={c.imageUrl} size={22} radius="sm">
                  {c.name.slice(0, 1)}
                </Avatar>
                <Text size="sm" fw={600}>
                  {c.label}
                </Text>
                {c.hint && (
                  <Text size="xs" c="dimmed">
                    {c.hint}
                  </Text>
                )}
              </Group>
            </UnstyledButton>
          ))}
        </Paper>
      )}

      {files.length > 0 && (
        <Group gap={6} mb={6}>
          {files.map((f) => (
            <Paper key={f.key} withBorder px="xs" py={4} radius="md">
              <Group gap={6} wrap="nowrap">
                {!f.uploaded && !f.error && <Loader size={12} />}
                <Text size="xs" maw={160} truncate c={f.error ? 'red' : undefined}>
                  {f.name}
                </Text>
                <Text size="xs" c={f.error ? 'red' : 'dimmed'}>
                  {f.error ?? formatSize(f.size)}
                </Text>
                <CloseButton size="xs" onClick={() => setFiles((all) => all.filter((p) => p.key !== f.key))} aria-label="添付を外す" />
              </Group>
            </Paper>
          ))}
        </Group>
      )}

      <Textarea
        ref={ref}
        autoFocus={autoFocus}
        autosize
        minRows={1}
        maxRows={8}
        placeholder={placeholder}
        value={body}
        error={error}
        onChange={(e) => {
          const value = e.currentTarget.value
          setBody(value)
          updateMention(value, e.currentTarget.selectionStart)
          const now = Date.now()
          if (value.trim() && now - lastPing.current > TYPING_PING_MS) {
            lastPing.current = now
            startTyping({ channelId, parentId }).catch(() => {})
          }
        }}
        onPaste={(e) => {
          const pasted = Array.from(e.clipboardData.files)
          if (pasted.length > 0) {
            e.preventDefault()
            void upload(pasted)
          }
        }}
        onBlur={() => setMention(null)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (mention && candidates.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSelected((s) => (s + 1) % candidates.length)
              return
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSelected((s) => (s - 1 + candidates.length) % candidates.length)
              return
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault()
              pickMention(candidates[selected].label)
              return
            }
            if (e.key === 'Escape') {
              setMention(null)
              return
            }
          }
          // Enter で送信、Shift+Enter で改行。変換確定の Enter は送らない
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            void submit()
          }
        }}
        leftSectionPointerEvents="all"
        leftSection={
          <FileButton onChange={(list) => void upload(list)} multiple>
            {(props) => (
              <ActionIcon {...props} variant="subtle" color="gray" aria-label="ファイルを添付">
                📎
              </ActionIcon>
            )}
          </FileButton>
        }
        rightSectionPointerEvents="all"
        rightSection={
          <ActionIcon onClick={submit} disabled={!canSend} aria-label="送信" variant="filled">
            ↑
          </ActionIcon>
        }
      />
    </Box>
  )
}
