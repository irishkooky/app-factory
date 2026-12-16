import { useEffect, useState } from 'react'
import {
  AppShell,
  Burger,
  Button,
  Card,
  Center,
  Loader,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useMutation, useQuery } from 'convex/react'
import { errorMessage } from '../lib/errors'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { Sidebar } from './Sidebar'
import { ChannelView } from './ChannelView'

type Search = { w?: string; c?: string; join?: string }

export function Workspace({
  search,
  setSearch,
}: {
  search: Search
  setSearch: (next: Search) => void
}) {
  const workspaces = useQuery(api.workspaces.listMine)

  if (search.join) {
    return <JoinCard code={search.join} onDone={(w) => setSearch({ w })} />
  }
  if (workspaces === undefined) {
    return (
      <Center h="100dvh">
        <Loader />
      </Center>
    )
  }
  if (workspaces.length === 0) {
    return <CreateFirstWorkspace onCreated={(w) => setSearch({ w })} />
  }

  const current = workspaces.find((w) => w._id === search.w) ?? workspaces[0]
  return (
    <Shell
      key={current._id}
      workspaces={workspaces}
      workspaceId={current._id}
      channelId={search.c as Id<'channels'> | undefined}
      onSelect={(w, c) => setSearch({ w, c })}
    />
  )
}

function Shell({
  workspaces,
  workspaceId,
  channelId,
  onSelect,
}: {
  workspaces: { _id: Id<'workspaces'>; name: string }[]
  workspaceId: Id<'workspaces'>
  channelId: Id<'channels'> | undefined
  onSelect: (w: string, c?: string) => void
}) {
  const [opened, { toggle, close }] = useDisclosure()
  const channels = useQuery(api.channels.list, { workspaceId })
  const current = channels?.find((c) => c._id === channelId) ?? channels?.find((c) => c.name === 'general') ?? channels?.[0]

  return (
    <AppShell
      navbar={{ width: 260, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding={0}
    >
      <AppShell.Navbar>
        <Sidebar
          workspaces={workspaces}
          workspaceId={workspaceId}
          channels={channels}
          currentChannelId={current?._id}
          onSelectWorkspace={(w) => {
            onSelect(w)
            close()
          }}
          onSelectChannel={(c) => {
            onSelect(workspaceId, c)
            close()
          }}
        />
      </AppShell.Navbar>
      <AppShell.Main h="100dvh" style={{ display: 'flex', flexDirection: 'column' }}>
        {current ? (
          <ChannelView
            key={current._id}
            channelId={current._id}
            channelName={current.name}
            menuButton={
              <Burger opened={opened} onClick={toggle} size="sm" hiddenFrom="sm" aria-label="チャンネル一覧" />
            }
          />
        ) : (
          <Center flex={1}>
            <Loader />
          </Center>
        )}
      </AppShell.Main>
    </AppShell>
  )
}

function CreateFirstWorkspace({ onCreated }: { onCreated: (w: string) => void }) {
  const create = useMutation(api.workspaces.create)
  const [name, setName] = useState('マイチーム')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      onCreated(await create({ name }))
    } catch (err) {
      setError(errorMessage(err, '作成に失敗しました'))
      setBusy(false)
    }
  }

  return (
    <Center h="100dvh" p="md">
      <Card withBorder padding="xl" maw={420} w="100%">
        <Stack>
          <Title order={2}>ワークスペースを作る</Title>
          <Text c="dimmed" size="sm">
            #general チャンネル付きで作ります。あとで招待リンクを送ってメンバーを呼べます。
          </Text>
          <TextInput
            label="名前"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void submit()
            }}
            error={error}
          />
          <Button onClick={submit} loading={busy} disabled={name.trim().length === 0}>
            作成して始める
          </Button>
        </Stack>
      </Card>
    </Center>
  )
}

function JoinCard({ code, onDone }: { code: string; onDone: (w: string) => void }) {
  const preview = useQuery(api.workspaces.preview, { code })
  const join = useMutation(api.workspaces.join)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 参加済みならそのまま開く
  useEffect(() => {
    if (preview?.joined) onDone(preview._id)
  }, [preview, onDone])

  return (
    <Center h="100dvh" p="md">
      <Card withBorder padding="xl" maw={420} w="100%">
        {preview === undefined ? (
          <Center>
            <Loader />
          </Center>
        ) : preview === null ? (
          <Stack>
            <Title order={3}>招待リンクが無効です</Title>
            <Text c="dimmed" size="sm">
              リンクが作り直された可能性があります。招待した人に新しいリンクをもらってください。
            </Text>
            <Button variant="light" onClick={() => onDone('')}>
              自分のワークスペースへ
            </Button>
          </Stack>
        ) : (
          <Stack>
            <Text c="dimmed" size="sm">
              ワークスペースに招待されています
            </Text>
            <Title order={2}>{preview.name}</Title>
            {error && (
              <Text c="red" size="sm">
                {error}
              </Text>
            )}
            <Button
              loading={busy}
              onClick={async () => {
                setBusy(true)
                setError(null)
                try {
                  onDone(await join({ code }))
                } catch (err) {
                  setError(errorMessage(err, '参加に失敗しました'))
                  setBusy(false)
                }
              }}
            >
              参加する
            </Button>
          </Stack>
        )}
      </Card>
    </Center>
  )
}
