import { useState } from 'react'
import {
  ActionIcon,
  Avatar,
  Badge,
  Box,
  Button,
  CloseButton,
  CopyButton,
  Divider,
  Group,
  Loader,
  Menu,
  NavLink,
  Popover,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useMutation, useQuery } from 'convex/react'
import { UserButton } from '@clerk/clerk-react'
import type { FunctionReturnType } from 'convex/server'
import { errorMessage } from '../lib/errors'
import { formatDateTime } from '../lib/format'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { dmLabel, useWorkspace } from './WorkspaceContext'

export type SidebarRow = FunctionReturnType<typeof api.channels.sidebar>[number]

type Props = {
  workspaces: { _id: Id<'workspaces'>; name: string }[]
  rows: SidebarRow[] | undefined
  currentChannelId: Id<'channels'> | undefined
  onSelectWorkspace: (w: string) => void
  onSelectChannel: (c: string, thread?: string) => void
}

export function Sidebar(props: Props) {
  const { workspaces, rows, currentChannelId, onSelectChannel } = props
  const { workspaceId, me, memberById } = useWorkspace()
  const current = workspaces.find((w) => w._id === workspaceId)
  const [search, setSearch] = useState('')

  const channels = (rows ?? []).filter((r) => r.kind !== 'dm')
  const dms = (rows ?? [])
    .filter((r) => r.kind === 'dm')
    .sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0))

  return (
    <Stack h="100%" gap={0}>
      <Group justify="space-between" p="md" pb="xs" wrap="nowrap">
        <WorkspaceMenu {...props} name={current?.name ?? ''} />
        <InvitePopover workspaceId={workspaceId} />
      </Group>
      <Box px="md" pb="sm">
        <TextInput
          size="xs"
          placeholder="メッセージを検索"
          leftSection="🔍"
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
          rightSectionPointerEvents="all"
          rightSection={search ? <CloseButton size="xs" onClick={() => setSearch('')} aria-label="検索をやめる" /> : null}
        />
      </Box>
      <Divider />
      <ScrollArea flex={1} px="xs" py="sm">
        {search.trim() ? (
          <SearchResults
            text={search}
            onOpen={(c, t) => {
              setSearch('')
              onSelectChannel(c, t)
            }}
          />
        ) : (
          <>
            <SectionLabel>チャンネル</SectionLabel>
            {channels.map((c) => (
              <ChannelLink
                key={c._id}
                label={`# ${c.name}`}
                row={c}
                active={c._id === currentChannelId}
                onClick={() => onSelectChannel(c._id)}
              />
            ))}
            <AddChannel workspaceId={workspaceId} onCreated={onSelectChannel} />

            <SectionLabel mt="md">ダイレクトメッセージ</SectionLabel>
            {dms.map((c) => {
              const other = c.memberIds?.find((u) => u !== me) ?? me
              const m = memberById.get(other)
              return (
                <ChannelLink
                  key={c._id}
                  label={dmLabel(c.memberIds, me, memberById)}
                  avatar={m?.imageUrl}
                  row={c}
                  active={c._id === currentChannelId}
                  onClick={() => onSelectChannel(c._id)}
                />
              )
            })}
            <StartDm onOpened={onSelectChannel} />
          </>
        )}
      </ScrollArea>
      <Divider />
      <Group p="md">
        <UserButton showName />
      </Group>
    </Stack>
  )
}

function SectionLabel({ children, mt }: { children: string; mt?: string }) {
  return (
    <Text size="xs" c="dimmed" fw={700} px="sm" pb={4} mt={mt}>
      {children}
    </Text>
  )
}

function ChannelLink({
  label,
  row,
  active,
  avatar,
  onClick,
}: {
  label: string
  row: SidebarRow
  active: boolean
  avatar?: string
  onClick: () => void
}) {
  const unread = !active && row.unread > 0
  const mentions = active ? 0 : row.mentions
  return (
    <NavLink
      label={label}
      active={active}
      onClick={onClick}
      fw={unread ? 700 : undefined}
      c={unread || active ? undefined : 'dimmed'}
      leftSection={
        avatar !== undefined || row.kind === 'dm' ? (
          <Avatar src={avatar} size={20} radius="sm">
            {label.slice(0, 1)}
          </Avatar>
        ) : undefined
      }
      rightSection={
        mentions > 0 ? (
          <Badge size="sm" color="red" circle={mentions < 10}>
            {mentions > 99 ? '99+' : mentions}
          </Badge>
        ) : undefined
      }
      styles={{ root: { borderRadius: 'var(--mantine-radius-md)' }, label: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }}
    />
  )
}

function SearchResults({ text, onOpen }: { text: string; onOpen: (c: string, thread?: string) => void }) {
  const { workspaceId, me, memberById } = useWorkspace()
  const [debounced] = useDebouncedValue(text.trim(), 300)
  const hits = useQuery(api.messages.search, debounced ? { workspaceId, text: debounced } : 'skip')
  const rows = useQuery(api.channels.sidebar, { workspaceId })

  if (hits === undefined) {
    return (
      <Group justify="center" py="md">
        <Loader size="sm" />
      </Group>
    )
  }
  if (hits.length === 0) {
    return (
      <Text size="sm" c="dimmed" ta="center" py="md">
        「{debounced}」は見つかりませんでした
      </Text>
    )
  }
  return (
    <Stack gap={4}>
      <Text size="xs" c="dimmed" px="sm">
        {hits.length >= 50 ? '新しい50件' : `${hits.length}件`}
      </Text>
      {hits.map((m) => {
        const row = rows?.find((r) => r._id === m.channelId)
        const where = m.channelKind === 'dm' ? dmLabel(row?.memberIds, me, memberById) : `# ${m.channelName}`
        return (
          <UnstyledButton
            key={m._id}
            p="xs"
            style={{ borderRadius: 6 }}
            onClick={() => onOpen(m.channelId, m.parentId ?? (m.replyCount ? m._id : undefined))}
          >
            <Group gap={6} wrap="nowrap">
              <Text size="xs" fw={700} truncate>
                {m.authorName}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {where}
                {m.parentId ? '（スレッド）' : ''} · {formatDateTime(m._creationTime)}
              </Text>
            </Group>
            <Text size="sm" lineClamp={2}>
              {m.body || (m.attachments ?? []).map((a) => a.name).join(', ')}
            </Text>
          </UnstyledButton>
        )
      })}
    </Stack>
  )
}

function WorkspaceMenu({ name, workspaces, onSelectWorkspace }: Props & { name: string }) {
  const { workspaceId } = useWorkspace()
  const create = useMutation(api.workspaces.create)
  const rename = useMutation(api.workspaces.rename)
  const leave = useMutation(api.workspaces.leave)
  const members = useQuery(api.workspaces.members, { workspaceId })
  const [mode, setMode] = useState<'menu' | 'create' | 'rename' | 'leave'>('menu')
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (mode === 'create' || mode === 'rename') {
    return (
      <TextInput
        autoFocus
        size="xs"
        placeholder={mode === 'create' ? '新しいワークスペース名' : 'ワークスペース名'}
        value={draft}
        error={error}
        onChange={(e) => setDraft(e.currentTarget.value)}
        onBlur={() => setMode('menu')}
        onKeyDown={async (e) => {
          if (e.key === 'Escape') setMode('menu')
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && draft.trim()) {
            setError(null)
            try {
              if (mode === 'create') {
                const id = await create({ name: draft })
                onSelectWorkspace(id)
              } else {
                await rename({ workspaceId, name: draft })
              }
              setMode('menu')
            } catch (err) {
              setError(errorMessage(err, '保存に失敗しました'))
            }
          }
        }}
        style={{ flex: 1 }}
      />
    )
  }

  if (mode === 'leave') {
    const last = (members?.length ?? 0) <= 1
    return (
      <Stack gap={4} style={{ flex: 1 }}>
        <Text size="xs">
          {last
            ? `「${name}」はあなただけです。退出するとワークスペースごと削除されます。`
            : `「${name}」から退出しますか？`}
        </Text>
        <Group gap={4}>
          <Button
            size="compact-xs"
            color="red"
            onClick={async () => {
              await leave({ workspaceId })
              setMode('menu')
              onSelectWorkspace('')
            }}
          >
            {last ? '削除して退出' : '退出する'}
          </Button>
          <Button size="compact-xs" variant="subtle" color="gray" onClick={() => setMode('menu')}>
            やめる
          </Button>
        </Group>
      </Stack>
    )
  }

  return (
    <Menu position="bottom-start" width={260}>
      <Menu.Target>
        <UnstyledButton style={{ minWidth: 0, flex: 1 }}>
          <Text fw={700} truncate>
            {name} ▾
          </Text>
          <Text size="xs" c="dimmed">
            メンバー {members?.length ?? '…'}人
          </Text>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>ワークスペース</Menu.Label>
        {workspaces.map((w) => (
          <Menu.Item key={w._id} onClick={() => onSelectWorkspace(w._id)} fw={w._id === workspaceId ? 700 : undefined}>
            {w.name}
          </Menu.Item>
        ))}
        <Menu.Item
          onClick={() => {
            setDraft('')
            setError(null)
            setMode('create')
          }}
        >
          ＋ 新しいワークスペース
        </Menu.Item>
        <Menu.Divider />
        <Menu.Label>メンバー</Menu.Label>
        {members?.map((m) => (
          <Menu.Item key={m.userId} leftSection={<Avatar src={m.imageUrl} size={18} radius="sm">{m.name.slice(0, 1)}</Avatar>} disabled>
            <Text size="sm" c="var(--mantine-color-text)">{m.name}</Text>
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Item
          onClick={() => {
            setDraft(name)
            setError(null)
            setMode('rename')
          }}
        >
          名前を変える
        </Menu.Item>
        <Menu.Item color="red" onClick={() => setMode('leave')}>
          このワークスペースから退出
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}

function StartDm({ onOpened }: { onOpened: (c: string) => void }) {
  const { workspaceId, members, me } = useWorkspace()
  const openDm = useMutation(api.channels.openDm)
  const sorted = [...members].sort((a, b) => (a.userId === me ? 1 : b.userId === me ? -1 : a.name.localeCompare(b.name)))
  return (
    <Menu position="bottom-start" width={240}>
      <Menu.Target>
        <NavLink label="＋ DMを始める" c="dimmed" styles={{ root: { borderRadius: 'var(--mantine-radius-md)' } }} />
      </Menu.Target>
      <Menu.Dropdown>
        {sorted.length <= 1 && (
          <Menu.Label>まだ他のメンバーがいません。上の「招待」から呼べます</Menu.Label>
        )}
        {sorted.map((m) => (
          <Menu.Item
            key={m.userId}
            leftSection={
              <Avatar src={m.imageUrl} size={20} radius="sm">
                {m.name.slice(0, 1)}
              </Avatar>
            }
            onClick={async () => onOpened(await openDm({ workspaceId, userId: m.userId }))}
          >
            {m.userId === me ? `${m.name}（自分用メモ）` : m.name}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}

function InvitePopover({ workspaceId }: { workspaceId: Id<'workspaces'> }) {
  const code = useQuery(api.workspaces.inviteCode, { workspaceId })
  const rotate = useMutation(api.workspaces.rotateInvite)
  const url = code && typeof window !== 'undefined' ? `${window.location.origin}/?join=${code}` : ''

  return (
    <Popover position="bottom-end" width={300} withArrow shadow="md">
      <Popover.Target>
        <Button size="compact-xs" variant="light">
          招待
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <Text size="sm">このリンクを開いてログインした人が、このワークスペースに参加します。</Text>
          <TextInput
            value={url}
            readOnly
            size="xs"
            onFocus={(e) => e.currentTarget.select()}
            rightSectionWidth={64}
            rightSectionPointerEvents="all"
            rightSection={
              <CopyButton value={url}>
                {({ copied, copy }) => (
                  <Button size="compact-xs" variant={copied ? 'filled' : 'light'} onClick={copy}>
                    {copied ? '済み' : 'コピー'}
                  </Button>
                )}
              </CopyButton>
            }
          />
          <Button size="compact-xs" variant="subtle" color="gray" onClick={() => rotate({ workspaceId })}>
            リンクを作り直す（古いリンクは無効）
          </Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

function AddChannel({ workspaceId, onCreated }: { workspaceId: Id<'workspaces'>; onCreated: (c: string) => void }) {
  const create = useMutation(api.channels.create)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (!open) {
    return (
      <NavLink
        label="＋ チャンネルを追加"
        c="dimmed"
        onClick={() => setOpen(true)}
        styles={{ root: { borderRadius: 'var(--mantine-radius-md)' } }}
      />
    )
  }

  const submit = async () => {
    setError(null)
    try {
      const id = await create({ workspaceId, name: draft })
      setDraft('')
      setOpen(false)
      onCreated(id)
    } catch (err) {
      setError(errorMessage(err, '作成に失敗しました'))
    }
  }

  return (
    <TextInput
      autoFocus
      size="xs"
      mx="sm"
      mt={4}
      placeholder="チャンネル名"
      leftSection="#"
      value={draft}
      error={error}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={() => !draft.trim() && setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
        if (e.key === 'Enter' && !e.nativeEvent.isComposing && draft.trim()) void submit()
      }}
      rightSectionPointerEvents="all"
      rightSection={
        <ActionIcon size="sm" variant="subtle" onClick={submit} aria-label="作成">
          ↵
        </ActionIcon>
      }
    />
  )
}
