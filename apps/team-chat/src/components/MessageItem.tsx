import { useState } from 'react'
import {
  ActionIcon,
  Anchor,
  Avatar,
  Box,
  Button,
  Group,
  Image,
  Paper,
  Popover,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { errorMessage } from '../lib/errors'
import { formatDateTime, formatSize, formatTime, renderBody } from '../lib/format'
import { useWorkspace, type Message } from './WorkspaceContext'
import classes from './MessageItem.module.css'

export const EMOJIS = ['👍', '❤️', '😂', '🎉', '🙏', '👀', '✅', '🙌', '😮', '😢', '🔥', '💯', '👏', '🤔', '🆗', '🙇']

export function MessageItem({
  message,
  grouped,
  inThread = false,
}: {
  message: Message
  grouped: boolean
  inThread?: boolean
}) {
  const { me, members, memberById, openThread } = useWorkspace()
  const toggleReaction = useMutation(api.messages.toggleReaction)
  const togglePin = useMutation(api.messages.togglePin)
  const remove = useMutation(api.messages.remove)
  const [active, setActive] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const mine = message.userId === me
  const myName = memberById.get(me)?.name
  const mentionsMe = !mine && (message.mentionsAll || (message.mentions ?? []).includes(me))
  const names = members.map((m) => m.name)

  const run = async (fn: () => Promise<unknown>, fallback: string) => {
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(errorMessage(err, fallback))
    }
  }

  if (message.deleted) {
    return (
      <Group px="md" py={6} gap="sm" wrap="nowrap" align="flex-start">
        <Box w={36} style={{ flexShrink: 0 }} />
        <Box style={{ minWidth: 0, flex: 1 }}>
          <Text size="sm" c="dimmed" fs="italic">
            このメッセージは削除されました
          </Text>
          {!inThread && <ThreadSummary message={message} onOpen={() => openThread(message._id)} />}
        </Box>
      </Group>
    )
  }

  return (
    <Box
      className={classes.row}
      data-active={active || pickerOpen || confirmDelete}
      data-mention={mentionsMe}
      onClick={(e) => {
        // タッチ端末ではタップで操作ボタンを出す。リンクやボタンのタップは除く
        if ((e.target as HTMLElement).closest('a,button,textarea,input')) return
        setActive((v) => !v)
      }}
      onMouseLeave={() => setActive(false)}
    >
      {!editing && (
        <Paper className={classes.actions} data-open={pickerOpen || confirmDelete} withBorder shadow="xs" p={2} radius="md">
          <Popover opened={pickerOpen} onChange={setPickerOpen} position="bottom-end" shadow="md" withinPortal>
            <Popover.Target>
              <Tooltip label="リアクション" withinPortal>
                <ActionIcon variant="subtle" color="gray" onClick={() => setPickerOpen((v) => !v)} aria-label="リアクション">
                  ☺
                </ActionIcon>
              </Tooltip>
            </Popover.Target>
            <Popover.Dropdown p={6}>
              <SimpleGrid cols={8} spacing={2}>
                {EMOJIS.map((e) => (
                  <ActionIcon
                    key={e}
                    variant="subtle"
                    color="gray"
                    size="lg"
                    onClick={() => {
                      setPickerOpen(false)
                      void run(() => toggleReaction({ messageId: message._id, emoji: e }), 'リアクションに失敗しました')
                    }}
                  >
                    <span style={{ fontSize: 18 }}>{e}</span>
                  </ActionIcon>
                ))}
              </SimpleGrid>
            </Popover.Dropdown>
          </Popover>
          {!inThread && (
            <Tooltip label="スレッドで返信" withinPortal>
              <ActionIcon variant="subtle" color="gray" onClick={() => openThread(message._id)} aria-label="スレッドで返信">
                💬
              </ActionIcon>
            </Tooltip>
          )}
          <Tooltip label={message.pinnedAt ? 'ピンを外す' : 'ピン留め'} withinPortal>
            <ActionIcon
              variant={message.pinnedAt ? 'light' : 'subtle'}
              color={message.pinnedAt ? 'orange' : 'gray'}
              onClick={() => void run(() => togglePin({ messageId: message._id }), 'ピン留めに失敗しました')}
              aria-label="ピン留め"
            >
              📌
            </ActionIcon>
          </Tooltip>
          {mine && (
            <Tooltip label="編集" withinPortal>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditing(true)} aria-label="編集">
                ✎
              </ActionIcon>
            </Tooltip>
          )}
          {mine &&
            (confirmDelete ? (
              <Group gap={4} px={4}>
                <Button
                  size="compact-xs"
                  color="red"
                  onClick={() => void run(() => remove({ messageId: message._id }), '削除に失敗しました')}
                >
                  削除する
                </Button>
                <Button size="compact-xs" variant="subtle" color="gray" onClick={() => setConfirmDelete(false)}>
                  やめる
                </Button>
              </Group>
            ) : (
              <Tooltip label="削除" withinPortal>
                <ActionIcon variant="subtle" color="gray" onClick={() => setConfirmDelete(true)} aria-label="削除">
                  🗑
                </ActionIcon>
              </Tooltip>
            ))}
        </Paper>
      )}

      <Group px="md" py={grouped ? 2 : 6} gap="sm" wrap="nowrap" align="flex-start">
        <Box w={36} style={{ flexShrink: 0 }}>
          {grouped ? (
            <Text size="10px" c="dimmed" ta="right" pt={4} className={classes.time}>
              {formatTime(message._creationTime)}
            </Text>
          ) : (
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
                {formatDateTime(message._creationTime)}
              </Text>
              {message.pinnedAt && (
                <Text size="xs" c="orange">
                  📌 ピン留め
                </Text>
              )}
            </Group>
          )}
          {editing ? (
            <EditBox message={message} onDone={() => setEditing(false)} />
          ) : (
            message.body && (
              <Text size="sm" component="div" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {renderBody(message.body, names, myName)}
                {message.editedAt && (
                  <Text span size="xs" c="dimmed">
                    {' '}
                    (編集済み)
                  </Text>
                )}
              </Text>
            )
          )}
          <Attachments attachments={message.attachments} />
          {(message.reactions ?? []).length > 0 && (
            <Group gap={4} mt={4}>
              {(message.reactions ?? []).map((r) => {
                const reacted = r.userIds.includes(me)
                const who = r.userIds.map((u) => memberById.get(u)?.name ?? '退出したメンバー').join('、')
                return (
                  <Tooltip key={r.emoji} label={`${who} がリアクション`} withinPortal multiline maw={260}>
                    <Button
                      size="compact-xs"
                      radius="xl"
                      variant={reacted ? 'light' : 'default'}
                      onClick={() =>
                        void run(() => toggleReaction({ messageId: message._id, emoji: r.emoji }), 'リアクションに失敗しました')
                      }
                    >
                      <span style={{ fontSize: 14 }}>{r.emoji}</span>
                      <Text span size="xs" ml={4}>
                        {r.userIds.length}
                      </Text>
                    </Button>
                  </Tooltip>
                )
              })}
              <ActionIcon size="sm" radius="xl" variant="default" onClick={() => setPickerOpen(true)} aria-label="リアクションを追加">
                <Text size="xs">＋</Text>
              </ActionIcon>
            </Group>
          )}
          {!inThread && <ThreadSummary message={message} onOpen={() => openThread(message._id)} />}
          {error && (
            <Text size="xs" c="red">
              {error}
            </Text>
          )}
        </Box>
      </Group>
    </Box>
  )
}

function ThreadSummary({ message, onOpen }: { message: Message; onOpen: () => void }) {
  const { memberById } = useWorkspace()
  const count = message.replyCount ?? 0
  if (count === 0) return null
  return (
    <UnstyledButton onClick={onOpen} mt={4} py={2} px={4} style={{ borderRadius: 6 }}>
      <Group gap={6}>
        <Avatar.Group spacing={6}>
          {(message.replyUserIds ?? []).slice(0, 3).map((u) => {
            const m = memberById.get(u)
            return (
              <Avatar key={u} src={m?.imageUrl} size={20} radius="sm">
                {m?.name.slice(0, 1)}
              </Avatar>
            )
          })}
        </Avatar.Group>
        <Text size="xs" c="blue" fw={600}>
          {count}件の返信
        </Text>
        {message.lastReplyAt && (
          <Text size="xs" c="dimmed">
            最終返信 {formatDateTime(message.lastReplyAt)}
          </Text>
        )}
      </Group>
    </UnstyledButton>
  )
}

function Attachments({ attachments }: { attachments: Message['attachments'] }) {
  if (attachments.length === 0) return null
  return (
    <Stack gap={6} mt={4}>
      {attachments.map((a) =>
        a.url && a.contentType?.startsWith('image/') ? (
          <Anchor key={a.storageId} href={a.url} target="_blank" rel="noreferrer">
            <Image src={a.url} alt={a.name} maw={360} mah={280} fit="contain" radius="md" w="auto" />
          </Anchor>
        ) : (
          <Paper key={a.storageId} withBorder p="xs" radius="md" maw={360}>
            <Group gap="xs" wrap="nowrap">
              <Text size="lg">📄</Text>
              <Box style={{ minWidth: 0 }}>
                {a.url ? (
                  <Anchor href={a.url} target="_blank" rel="noreferrer" size="sm" truncate display="block">
                    {a.name}
                  </Anchor>
                ) : (
                  <Text size="sm" truncate>
                    {a.name}
                  </Text>
                )}
                <Text size="xs" c="dimmed">
                  {formatSize(a.size)}
                </Text>
              </Box>
            </Group>
          </Paper>
        ),
      )}
    </Stack>
  )
}

function EditBox({ message, onDone }: { message: Message; onDone: () => void }) {
  const edit = useMutation(api.messages.edit)
  const [body, setBody] = useState(message.body)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setError(null)
    try {
      await edit({ messageId: message._id, body })
      onDone()
    } catch (err) {
      setError(errorMessage(err, '保存に失敗しました'))
    }
  }
  return (
    <Stack gap={4} mt={2}>
      <Textarea
        autoFocus
        autosize
        minRows={1}
        maxRows={10}
        value={body}
        error={error}
        onChange={(e) => setBody(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onDone()
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void save()
          }
        }}
      />
      <Group gap="xs">
        <Button size="compact-xs" onClick={save}>
          保存
        </Button>
        <Button size="compact-xs" variant="subtle" color="gray" onClick={onDone}>
          キャンセル
        </Button>
        <Text size="xs" c="dimmed">
          Enter で保存 / Esc でキャンセル
        </Text>
      </Group>
    </Stack>
  )
}
