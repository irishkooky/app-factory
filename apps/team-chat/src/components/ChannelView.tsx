import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ActionIcon,
  Anchor,
  Avatar,
  Box,
  Button,
  Center,
  Divider,
  Group,
  Loader,
  Stack,
  Text,
  Textarea,
} from '@mantine/core'
import { useMutation, usePaginatedQuery } from 'convex/react'
import { errorMessage } from '../lib/errors'
import { api } from '../../convex/_generated/api'
import type { Doc, Id } from '../../convex/_generated/dataModel'

const PAGE = 50
/** 同じ人の連投をまとめる間隔 */
const GROUP_MS = 5 * 60 * 1000

export function ChannelView({
  channelId,
  channelName,
  menuButton,
}: {
  channelId: Id<'channels'>
  channelName: string
  menuButton: ReactNode
}) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.messages.list,
    { channelId },
    { initialNumItems: PAGE },
  )
  // 取得は新しい順。表示は古い順
  const messages = [...results].reverse()

  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const prevHeight = useRef(0)
  const prevNewest = useRef<string | undefined>(undefined)

  // 新着は下に追従し、過去ログ読み込みでは表示位置を保つ
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const newest = messages.at(-1)?._id
    if (newest !== prevNewest.current) {
      if (stickToBottom.current) el.scrollTop = el.scrollHeight
    } else if (prevHeight.current > 0) {
      el.scrollTop += el.scrollHeight - prevHeight.current
    }
    prevNewest.current = newest
    prevHeight.current = el.scrollHeight
  })

  return (
    <>
      <Group h={52} px="md" gap="sm" wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-gray-3)', flexShrink: 0 }}>
        {menuButton}
        <Text fw={700} truncate>
          # {channelName}
        </Text>
      </Group>

      <Box
        ref={scrollRef}
        flex={1}
        style={{ overflowY: 'auto', minHeight: 0 }}
        onScroll={(e) => {
          const el = e.currentTarget
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
      >
        <Stack gap={0} py="sm" mih="100%" justify="flex-end">
          {status === 'CanLoadMore' && (
            <Center py="xs">
              <Button size="compact-sm" variant="subtle" onClick={() => loadMore(PAGE)}>
                さらに前を読み込む
              </Button>
            </Center>
          )}
          {status === 'LoadingMore' && (
            <Center py="xs">
              <Loader size="sm" />
            </Center>
          )}
          {status === 'Exhausted' && (
            <Text c="dimmed" size="sm" ta="center" py="lg">
              ここが # {channelName} のはじまりです
            </Text>
          )}
          {status === 'LoadingFirstPage' ? (
            <Center py="xl">
              <Loader />
            </Center>
          ) : (
            messages.map((m, i) => {
              const prev = messages[i - 1]
              const newDay = !prev || dayKey(prev._creationTime) !== dayKey(m._creationTime)
              const grouped =
                !newDay && prev.userId === m.userId && m._creationTime - prev._creationTime < GROUP_MS
              return (
                <Fragment key={m._id}>
                  {newDay && (
                    <Divider my="sm" mx="md" labelPosition="center" label={formatDay(m._creationTime)} />
                  )}
                  <MessageRow message={m} grouped={grouped} />
                </Fragment>
              )
            })
          )}
        </Stack>
      </Box>

      <Composer
        channelId={channelId}
        channelName={channelName}
        onSent={() => {
          stickToBottom.current = true
        }}
      />
    </>
  )
}

function MessageRow({ message, grouped }: { message: Doc<'messages'>; grouped: boolean }) {
  return (
    <Group
      px="md"
      py={grouped ? 2 : 6}
      gap="sm"
      wrap="nowrap"
      align="flex-start"
    >
      <Box w={36} style={{ flexShrink: 0 }}>
        {!grouped && (
          <Avatar src={message.authorImage} alt={message.authorName} size={36} radius="md">
            {message.authorName.slice(0, 1)}
          </Avatar>
        )}
      </Box>
      <Box style={{ minWidth: 0, flex: 1 }}>
        {!grouped && (
          <Group gap={8} align="baseline">
            <Text fw={700} size="sm">
              {message.authorName}
            </Text>
            <Text size="xs" c="dimmed">
              {formatTime(message._creationTime)}
            </Text>
          </Group>
        )}
        <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {linkify(message.body)}
        </Text>
      </Box>
    </Group>
  )
}

function Composer({
  channelId,
  channelName,
  onSent,
}: {
  channelId: Id<'channels'>
  channelName: string
  onSent: () => void
}) {
  const send = useMutation(api.messages.send)
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const text = body
    if (!text.trim()) return
    setBody('')
    setError(null)
    onSent()
    try {
      await send({ channelId, body: text })
    } catch (err) {
      setBody(text)
      setError(errorMessage(err, '送信に失敗しました'))
    }
  }

  return (
    <Box p="md" pt={0} style={{ flexShrink: 0 }}>
      <Textarea
        autosize
        minRows={1}
        maxRows={8}
        placeholder={`# ${channelName} へのメッセージ`}
        value={body}
        error={error}
        onChange={(e) => setBody(e.currentTarget.value)}
        onKeyDown={(e) => {
          // Enter で送信、Shift+Enter で改行。変換確定の Enter は送らない
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void submit()
          }
        }}
        rightSectionPointerEvents="all"
        rightSection={
          <ActionIcon onClick={submit} disabled={!body.trim()} aria-label="送信" variant="filled">
            ↑
          </ActionIcon>
        }
      />
    </Box>
  )
}

const URL_RE = /(https?:\/\/[^\s<>"']+)/g

function linkify(text: string) {
  return text.split(URL_RE).map((part, i) =>
    i % 2 === 1 ? (
      <Anchor key={i} href={part} target="_blank" rel="noreferrer" inherit>
        {part}
      </Anchor>
    ) : (
      part
    ),
  )
}

function dayKey(t: number) {
  const d = new Date(t)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

function formatDay(t: number) {
  return new Date(t).toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  })
}

function formatTime(t: number) {
  return new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
}
