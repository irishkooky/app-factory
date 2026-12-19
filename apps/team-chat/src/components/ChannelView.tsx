import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ActionIcon,
  Box,
  Button,
  Center,
  Divider,
  Group,
  Indicator,
  Loader,
  Popover,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { errorMessage } from '../lib/errors'
import { GROUP_MS, dayKey, formatDateTime, formatDay } from '../lib/format'
import { Composer } from './Composer'
import { MessageItem } from './MessageItem'
import { TypingIndicator } from './TypingIndicator'
import { useWorkspace } from './WorkspaceContext'

const PAGE = 50

export type ChannelInfo = {
  _id: Id<'channels'>
  name: string
  label: string
  kind: 'channel' | 'dm'
  topic?: string
  lastReadAt: number
}

export function ChannelView({ channel, menuButton }: { channel: ChannelInfo; menuButton: ReactNode }) {
  const { me } = useWorkspace()
  const channelId = channel._id
  const { results, status, loadMore } = usePaginatedQuery(api.messages.list, { channelId }, { initialNumItems: PAGE })
  const markRead = useMutation(api.channels.markRead)
  // 取得は新しい順。表示は古い順
  const messages = [...results].reverse()

  // 開いた時点の既読位置。ここより新しい他人の投稿の前に「新着」線を引く
  // 開いたあとに届いた投稿は見ながら読んでいるので、線の対象にしない
  const [readMark] = useState(channel.lastReadAt)
  const [openedAt] = useState(() => Date.now())
  const firstUnread = messages.find(
    (m) => m._creationTime > readMark && m._creationTime <= openedAt && m.userId !== me,
  )?._id

  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const prevHeight = useRef(0)
  const prevNewest = useRef<string | undefined>(undefined)
  const scrolledToUnread = useRef(false)

  // 新着は下に追従し、過去ログ読み込みでは表示位置を保つ
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const newest = messages.at(-1)?._id
    if (!scrolledToUnread.current && status !== 'LoadingFirstPage') {
      scrolledToUnread.current = true
      const target = firstUnread ? el.querySelector(`[data-unread-line]`) : null
      if (target instanceof HTMLElement) {
        el.scrollTop = target.offsetTop - 40
        stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
      } else {
        el.scrollTop = el.scrollHeight
      }
    } else if (newest !== prevNewest.current) {
      if (stickToBottom.current) el.scrollTop = el.scrollHeight
    } else if (prevHeight.current > 0) {
      el.scrollTop += el.scrollHeight - prevHeight.current
    }
    prevNewest.current = newest
    prevHeight.current = el.scrollHeight
  })

  // 見ている間は既読にする（タブが裏にあるときは既読にしない）
  const newestId = messages.at(-1)?._id
  useEffect(() => {
    const mark = () => {
      if (document.visibilityState === 'visible') markRead({ channelId }).catch(() => {})
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [channelId, newestId, markRead])

  const prefix = channel.kind === 'dm' ? '@ ' : '# '

  return (
    <>
      <Group h={52} px="md" gap="sm" wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-gray-3)', flexShrink: 0 }}>
        {menuButton}
        <ChannelTitle channel={channel} prefix={prefix} />
        <Box style={{ flex: 1, minWidth: 0 }}>
          <TopicEditor channelId={channelId} topic={channel.topic} />
        </Box>
        <PinnedPopover channelId={channelId} />
      </Group>

      <Box
        ref={scrollRef}
        flex={1}
        style={{ overflowY: 'auto', minHeight: 0, position: 'relative' }}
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
              ここが {prefix}
              {channel.label} のはじまりです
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
              const unreadLine = m._id === firstUnread
              const grouped =
                !newDay &&
                !unreadLine &&
                !prev.deleted &&
                (prev.replyCount ?? 0) === 0 &&
                prev.userId === m.userId &&
                m._creationTime - prev._creationTime < GROUP_MS
              return (
                <Fragment key={m._id}>
                  {newDay && <Divider my="sm" mx="md" labelPosition="center" label={formatDay(m._creationTime)} />}
                  {unreadLine && (
                    <Box data-unread-line>
                      <Divider my={4} mx="md" color="red.5" labelPosition="right" label={<Text size="xs" c="red" fw={700}>新着</Text>} />
                    </Box>
                  )}
                  <MessageItem message={m} grouped={grouped} />
                </Fragment>
              )
            })
          )}
        </Stack>
      </Box>

      <TypingIndicator channelId={channelId} />
      <Composer
        key={channelId}
        channelId={channelId}
        placeholder={`${prefix}${channel.label} へのメッセージ（@でメンション）`}
        onSent={() => {
          stickToBottom.current = true
        }}
      />
    </>
  )
}

function ChannelTitle({ channel, prefix }: { channel: ChannelInfo; prefix: string }) {
  const rename = useMutation(api.channels.rename)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(channel.name)
  const [error, setError] = useState<string | null>(null)

  if (channel.kind === 'dm' || !editing) {
    return (
      <Tooltip label="クリックして名前を変える" disabled={channel.kind === 'dm'} withinPortal>
        <UnstyledButton
          onClick={() => {
            if (channel.kind === 'dm') return
            setDraft(channel.name)
            setEditing(true)
          }}
          style={{ minWidth: 0, flexShrink: 1 }}
        >
          <Text fw={700} truncate maw={240}>
            {prefix}
            {channel.label}
          </Text>
        </UnstyledButton>
      </Tooltip>
    )
  }

  const save = async () => {
    setError(null)
    try {
      await rename({ channelId: channel._id, name: draft })
      setEditing(false)
    } catch (err) {
      setError(errorMessage(err, '変更に失敗しました'))
    }
  }

  return (
    <TextInput
      autoFocus
      size="xs"
      leftSection="#"
      value={draft}
      error={error}
      w={200}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={() => setEditing(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setEditing(false)
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save()
      }}
    />
  )
}

function TopicEditor({ channelId, topic }: { channelId: Id<'channels'>; topic?: string }) {
  const setTopic = useMutation(api.channels.setTopic)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(topic ?? '')

  if (!editing) {
    return (
      <UnstyledButton
        onClick={() => {
          setDraft(topic ?? '')
          setEditing(true)
        }}
        maw="100%"
      >
        <Text size="xs" c="dimmed" truncate>
          {topic || 'トピックを追加'}
        </Text>
      </UnstyledButton>
    )
  }
  return (
    <TextInput
      autoFocus
      size="xs"
      placeholder="このチャンネルの説明"
      value={draft}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={() => setEditing(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setEditing(false)
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          setEditing(false)
          setTopic({ channelId, topic: draft }).catch(() => {})
        }
      }}
    />
  )
}

function PinnedPopover({ channelId }: { channelId: Id<'channels'> }) {
  const pinned = useQuery(api.messages.pinned, { channelId })
  const { openThread } = useWorkspace()
  const count = pinned?.length ?? 0
  return (
    <Popover position="bottom-end" width={340} shadow="md" withinPortal>
      <Popover.Target>
        <Indicator label={count} size={16} disabled={count === 0} color="orange">
          <ActionIcon variant="subtle" color="gray" aria-label="ピン留め一覧">
            📌
          </ActionIcon>
        </Indicator>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Text fw={700} size="sm" mb="xs">
          ピン留め
        </Text>
        {count === 0 ? (
          <Text size="sm" c="dimmed">
            メッセージの 📌 からピン留めできます
          </Text>
        ) : (
          <ScrollArea.Autosize mah={360}>
            <Stack gap={4}>
              {pinned?.map((m) => (
                <UnstyledButton
                  key={m._id}
                  p="xs"
                  style={{ borderRadius: 6, border: '1px solid var(--mantine-color-gray-3)' }}
                  onClick={() => openThread(m.parentId ?? m._id)}
                >
                  <Group gap={6}>
                    <Text size="xs" fw={700}>
                      {m.authorName}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {formatDateTime(m._creationTime)}
                    </Text>
                  </Group>
                  <Text size="sm" lineClamp={3} style={{ whiteSpace: 'pre-wrap' }}>
                    {m.body || m.attachments.map((a) => a.name).join(', ')}
                  </Text>
                </UnstyledButton>
              ))}
            </Stack>
          </ScrollArea.Autosize>
        )}
      </Popover.Dropdown>
    </Popover>
  )
}
