import { useEffect, useState } from 'react'
import { Text } from '@mantine/core'
import { useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'

/** 入力中の人を表示する。期限切れを消すため1秒ごとに時刻を進める */
export function TypingIndicator({ channelId, parentId }: { channelId: Id<'channels'>; parentId?: Id<'messages'> }) {
  const rows = useQuery(api.typing.list, { channelId })
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const names = (rows ?? []).filter((r) => r.until > now && r.parentId === parentId).map((r) => r.name)
  return (
    <Text size="xs" c="dimmed" px="md" h={18} style={{ flexShrink: 0 }}>
      {names.length === 0
        ? ''
        : names.length > 2
          ? '何人かが入力中…'
          : `${names.join('さんと')}さんが入力中…`}
    </Text>
  )
}
