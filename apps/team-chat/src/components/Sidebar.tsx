import { useState } from 'react'
import {
  ActionIcon,
  Button,
  CopyButton,
  Divider,
  Group,
  Menu,
  NavLink,
  Popover,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core'
import { useMutation, useQuery } from 'convex/react'
import { UserButton } from '@clerk/clerk-react'
import { errorMessage } from '../lib/errors'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'

type Props = {
  workspaces: { _id: Id<'workspaces'>; name: string }[]
  workspaceId: Id<'workspaces'>
  channels: { _id: Id<'channels'>; name: string }[] | undefined
  currentChannelId: Id<'channels'> | undefined
  onSelectWorkspace: (w: string) => void
  onSelectChannel: (c: string) => void
}

export function Sidebar(props: Props) {
  const { workspaces, workspaceId, channels, currentChannelId, onSelectChannel } = props
  const current = workspaces.find((w) => w._id === workspaceId)

  return (
    <Stack h="100%" gap={0}>
      <Group justify="space-between" p="md" wrap="nowrap">
        <WorkspaceMenu {...props} name={current?.name ?? ''} />
        <InvitePopover workspaceId={workspaceId} />
      </Group>
      <Divider />
      <ScrollArea flex={1} px="xs" py="sm">
        <Text size="xs" c="dimmed" fw={700} px="sm" pb={4}>
          チャンネル
        </Text>
        {channels?.map((c) => (
          <NavLink
            key={c._id}
            label={`# ${c.name}`}
            active={c._id === currentChannelId}
            onClick={() => onSelectChannel(c._id)}
            styles={{ root: { borderRadius: 'var(--mantine-radius-md)' } }}
          />
        ))}
        <AddChannel workspaceId={workspaceId} onCreated={onSelectChannel} />
      </ScrollArea>
      <Divider />
      <Group p="md">
        <UserButton showName />
      </Group>
    </Stack>
  )
}

function WorkspaceMenu({
  name,
  workspaces,
  workspaceId,
  onSelectWorkspace,
}: Props & { name: string }) {
  const create = useMutation(api.workspaces.create)
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState('')

  if (creating) {
    return (
      <TextInput
        autoFocus
        size="xs"
        placeholder="新しいワークスペース名"
        value={draft}
        onChange={(e) => setDraft(e.currentTarget.value)}
        onBlur={() => !draft.trim() && setCreating(false)}
        onKeyDown={async (e) => {
          if (e.key === 'Escape') setCreating(false)
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && draft.trim()) {
            const id = await create({ name: draft })
            setDraft('')
            setCreating(false)
            onSelectWorkspace(id)
          }
        }}
        style={{ flex: 1 }}
      />
    )
  }

  return (
    <Menu position="bottom-start" width={240}>
      <Menu.Target>
        <UnstyledButton style={{ minWidth: 0, flex: 1 }}>
          <Text fw={700} truncate>
            {name} ▾
          </Text>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>ワークスペース</Menu.Label>
        {workspaces.map((w) => (
          <Menu.Item
            key={w._id}
            onClick={() => onSelectWorkspace(w._id)}
            fw={w._id === workspaceId ? 700 : undefined}
          >
            {w.name}
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Item onClick={() => setCreating(true)}>＋ 新しいワークスペース</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}

function InvitePopover({ workspaceId }: { workspaceId: Id<'workspaces'> }) {
  const code = useQuery(api.workspaces.inviteCode, { workspaceId })
  const rotate = useMutation(api.workspaces.rotateInvite)
  const url =
    code && typeof window !== 'undefined' ? `${window.location.origin}/?join=${code}` : ''

  return (
    <Popover position="bottom-end" width={300} withArrow shadow="md">
      <Popover.Target>
        <Button size="compact-xs" variant="light">
          招待
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <Text size="sm">このリンクを開いた人がワークスペースに参加できます。</Text>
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
          <Button
            size="compact-xs"
            variant="subtle"
            color="gray"
            onClick={() => rotate({ workspaceId })}
          >
            リンクを作り直す（古いリンクは無効）
          </Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

function AddChannel({
  workspaceId,
  onCreated,
}: {
  workspaceId: Id<'workspaces'>
  onCreated: (c: string) => void
}) {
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
