import { useLayoutEffect, useRef } from 'react'
import { Box, Center, CloseButton, Divider, Group, Loader, Stack, Text } from '@mantine/core'
import { useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { Composer } from './Composer'
import { MessageItem } from './MessageItem'
import { TypingIndicator } from './TypingIndicator'
import { GROUP_MS } from '../lib/format'

export function ThreadPanel({
  parentId,
  channelLabel,
  onClose,
}: {
  parentId: Id<'messages'>
  channelLabel: string
  onClose: () => void
}) {
  const data = useQuery(api.messages.thread, { parentId })
  const scrollRef = useRef<HTMLDivElement>(null)
  const count = data?.replies.length ?? 0

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count])

  return (
    <Stack h="100%" gap={0}>
      <Group h={52} px="md" justify="space-between" wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-gray-3)', flexShrink: 0 }}>
        <Box style={{ minWidth: 0 }}>
          <Text fw={700}>スレッド</Text>
          <Text size="xs" c="dimmed" truncate>
            {channelLabel}
          </Text>
        </Box>
        <CloseButton onClick={onClose} aria-label="スレッドを閉じる" />
      </Group>
      <Box ref={scrollRef} flex={1} style={{ overflowY: 'auto', minHeight: 0 }} py="sm">
        {data === undefined ? (
          <Center py="xl">
            <Loader />
          </Center>
        ) : data === null ? (
          <Text c="dimmed" ta="center" py="xl" size="sm">
            このメッセージは削除されました
          </Text>
        ) : (
          <>
            <MessageItem message={data.parent} grouped={false} inThread />
            <Divider
              my="xs"
              mx="md"
              labelPosition="left"
              label={count > 0 ? `${count}件の返信` : 'まだ返信はありません'}
            />
            {data.replies.map((m, i) => {
              const prev = data.replies[i - 1]
              const grouped = !!prev && prev.userId === m.userId && m._creationTime - prev._creationTime < GROUP_MS
              return <MessageItem key={m._id} message={m} grouped={grouped} inThread />
            })}
          </>
        )}
      </Box>
      {data && data.parent.channelId && (
        <>
          <TypingIndicator channelId={data.parent.channelId} parentId={parentId} />
          <Composer key={parentId} channelId={data.parent.channelId} parentId={parentId} placeholder="返信する…" autoFocus />
        </>
      )}
    </Stack>
  )
}
