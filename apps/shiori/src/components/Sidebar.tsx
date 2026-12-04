import { useState } from 'react'
import {
  ActionIcon,
  Box,
  Button,
  Group,
  Menu,
  NavLink,
  ScrollArea,
  Text,
  TextInput,
} from '@mantine/core'
import type { Conversation, Shelf } from '../lib/store'

export function Sidebar({
  shelves,
  conversations,
  activeShelfId,
  activeConvId,
  onNewChat,
  onSelectShelf,
  onCreateShelf,
  onDeleteShelf,
  onSelectConv,
  onMoveConv,
  onDeleteConv,
}: {
  shelves: Shelf[]
  conversations: Conversation[]
  activeShelfId: string | null
  activeConvId: string | null
  onNewChat: () => void
  onSelectShelf: (id: string | null) => void
  onCreateShelf: (name: string) => void
  onDeleteShelf: (id: string) => void
  onSelectConv: (id: string) => void
  onMoveConv: (id: string, shelfId: string | null) => void
  onDeleteConv: (id: string) => void
}) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  const submitShelf = () => {
    const n = name.trim()
    if (n) onCreateShelf(n)
    setName('')
    setAdding(false)
  }

  const visible = conversations
    .filter((c) => activeShelfId === null || c.shelfId === activeShelfId)
    .sort((a, b) => b.updatedAt - a.updatedAt)

  return (
    <Box className="sidebar">
      <Group px="md" pt="md" pb="sm" gap={10}>
        <span className="mark" aria-hidden />
        <Text className="brand">しおり</Text>
      </Group>
      <Box px="sm" pb="sm">
        <Button fullWidth variant="light" justify="flex-start" onClick={onNewChat}>
          ＋ 新しい会話
        </Button>
      </Box>
      <ScrollArea style={{ flex: 1 }} px="sm">
        <Text className="side-label">棚</Text>
        <NavLink
          label="すべての会話"
          active={activeShelfId === null}
          onClick={() => onSelectShelf(null)}
          variant="subtle"
        />
        {shelves.map((s) => (
          <NavLink
            key={s.id}
            label={s.name}
            description={s.instruction ? s.instruction.split('\n')[0] : undefined}
            active={activeShelfId === s.id}
            onClick={() => onSelectShelf(s.id)}
            variant="subtle"
            rightSection={
              <Menu position="right-start" withinPortal>
                <Menu.Target>
                  <ActionIcon
                    component="span"
                    size="sm"
                    variant="subtle"
                    color="gray"
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`${s.name}の操作`}
                  >
                    ⋯
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown onClick={(e) => e.stopPropagation()}>
                  <Menu.Item color="red" onClick={() => onDeleteShelf(s.id)}>
                    棚を削除（会話は残ります）
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            }
          />
        ))}
        {adding ? (
          <TextInput
            size="xs"
            my={4}
            autoFocus
            placeholder="棚の名前"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') submitShelf()
              if (e.key === 'Escape') {
                setName('')
                setAdding(false)
              }
            }}
            onBlur={submitShelf}
          />
        ) : (
          <Button size="xs" variant="subtle" color="gray" onClick={() => setAdding(true)} mt={2}>
            ＋ 棚を作る
          </Button>
        )}

        <Text className="side-label" mt="md">
          会話
        </Text>
        {visible.length === 0 && (
          <Text size="xs" c="dimmed" px="sm" py={4}>
            まだありません
          </Text>
        )}
        {visible.map((c) => (
          <NavLink
            key={c.id}
            label={c.title}
            active={activeConvId === c.id}
            onClick={() => onSelectConv(c.id)}
            variant="subtle"
            color="gray"
            className="conv-link"
            rightSection={
              <Menu position="right-start" withinPortal>
                <Menu.Target>
                  <ActionIcon
                    component="span"
                    size="sm"
                    variant="subtle"
                    color="gray"
                    onClick={(e) => e.stopPropagation()}
                    aria-label="会話の操作"
                  >
                    ⋯
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown onClick={(e) => e.stopPropagation()}>
                  <Menu.Label>棚へ移動</Menu.Label>
                  <Menu.Item disabled={c.shelfId === null} onClick={() => onMoveConv(c.id, null)}>
                    棚に入れない
                  </Menu.Item>
                  {shelves.map((s) => (
                    <Menu.Item key={s.id} disabled={c.shelfId === s.id} onClick={() => onMoveConv(c.id, s.id)}>
                      {s.name}
                    </Menu.Item>
                  ))}
                  <Menu.Divider />
                  <Menu.Item color="red" onClick={() => onDeleteConv(c.id)}>
                    削除
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            }
          />
        ))}
      </ScrollArea>
      <Text size="xs" c="dimmed" p="md">
        会話はこのブラウザにだけ保存されます
      </Text>
    </Box>
  )
}
