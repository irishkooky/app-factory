import { useEffect, useMemo, useState } from 'react'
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
import { useDisclosure, useMediaQuery } from '@mantine/hooks'
import { useMutation, useQuery } from 'convex/react'
import { useUser } from '@clerk/clerk-react'
import { errorMessage } from '../lib/errors'
import { clearPendingInvite, loadPendingInvite } from '../lib/pendingInvite'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { Sidebar } from './Sidebar'
import { ChannelView } from './ChannelView'
import { ThreadPanel } from './ThreadPanel'
import { WorkspaceContext, dmLabel, type WorkspaceCtx } from './WorkspaceContext'

type Search = { w?: string; c?: string; t?: string; join?: string }

export function Workspace({
  search,
  setSearch,
}: {
  search: Search
  setSearch: (next: Search) => void
}) {
  const workspaces = useQuery(api.workspaces.listMine)
  // URL に招待コードが無くても、ログイン前に控えたコードがあれば参加画面を出す
  const [pending, setPending] = useState<string | undefined>(undefined)
  useEffect(() => {
    setPending(loadPendingInvite())
  }, [])
  const inviteCode = search.join ?? pending

  if (inviteCode) {
    return (
      <JoinCard
        code={inviteCode}
        onDone={(w) => {
          clearPendingInvite()
          setPending(undefined)
          setSearch({ w: w || undefined })
        }}
      />
    )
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
      threadId={search.t as Id<'messages'> | undefined}
      onSelect={(w, c, t) => setSearch({ w: w || undefined, c, t })}
    />
  )
}

function Shell({
  workspaces,
  workspaceId,
  channelId,
  threadId,
  onSelect,
}: {
  workspaces: { _id: Id<'workspaces'>; name: string }[]
  workspaceId: Id<'workspaces'>
  channelId: Id<'channels'> | undefined
  threadId: Id<'messages'> | undefined
  onSelect: (w: string, c?: string, t?: string) => void
}) {
  const [opened, { toggle, close }] = useDisclosure()
  const { user } = useUser()
  const me = user?.id ?? ''
  const rows = useQuery(api.channels.sidebar, { workspaceId })
  const members = useQuery(api.workspaces.members, { workspaceId })
  const wide = useMediaQuery('(min-width: 62em)')

  // 作った直後のチャンネルや DM は一覧に載るまで少しかかる。
  // その間に #general へ切り替えると、入力が別のチャンネルに送られてしまうので少し待つ
  const [graceOver, setGraceOver] = useState(false)
  useEffect(() => {
    setGraceOver(false)
    const id = setTimeout(() => setGraceOver(true), 3000)
    return () => clearTimeout(id)
  }, [channelId])
  const requested = rows?.find((c) => c._id === channelId)
  const currentRow =
    requested ??
    (channelId && !graceOver
      ? undefined
      : (rows?.find((c) => c.kind !== 'dm' && c.name === 'general') ?? rows?.find((c) => c.kind !== 'dm')))

  const ctx: WorkspaceCtx | null = useMemo(() => {
    if (!members) return null
    return {
      workspaceId,
      me,
      members,
      memberById: new Map(members.map((m) => [m.userId, m])),
      openThread: (parentId) => onSelect(workspaceId, currentRow?._id, parentId),
    }
  }, [members, me, workspaceId, currentRow?._id, onSelect])

  // タブのタイトルに未読（メンションと DM）の数を出す
  const totalMentions = (rows ?? []).reduce((n, r) => n + (r._id === currentRow?._id ? 0 : r.mentions), 0)
  const anyUnread = (rows ?? []).some((r) => r._id !== currentRow?._id && r.unread > 0)
  useEffect(() => {
    const name = workspaces.find((w) => w._id === workspaceId)?.name ?? 'team-chat'
    document.title = `${totalMentions > 0 ? `(${totalMentions}) ` : anyUnread ? '* ' : ''}${name} | team-chat`
  }, [totalMentions, anyUnread, workspaces, workspaceId])

  if (!ctx) {
    return (
      <Center h="100dvh">
        <Loader />
      </Center>
    )
  }

  const label = currentRow
    ? currentRow.kind === 'dm'
      ? dmLabel(currentRow.memberIds, me, ctx.memberById)
      : currentRow.name
    : ''
  const threadOpen = threadId !== undefined && currentRow !== undefined
  // 狭い画面ではスレッドを本文の位置に出す（横に並べる余裕がない）
  const threadInMain = threadOpen && wide === false
  const thread = threadOpen && (
    <ThreadPanel
      key={threadId}
      parentId={threadId}
      channelLabel={currentRow.kind === 'dm' ? label : `# ${label}`}
      onClose={() => onSelect(workspaceId, currentRow._id)}
    />
  )

  return (
    <WorkspaceContext.Provider value={ctx}>
      <AppShell
        navbar={{ width: 260, breakpoint: 'sm', collapsed: { mobile: !opened } }}
        aside={{ width: 400, breakpoint: 'md', collapsed: { desktop: !threadOpen || threadInMain, mobile: true } }}
        padding={0}
      >
        <AppShell.Navbar>
          <Sidebar
            workspaces={workspaces}
            rows={rows}
            currentChannelId={currentRow?._id}
            onSelectWorkspace={(w) => {
              onSelect(w)
              close()
            }}
            onSelectChannel={(c, t) => {
              onSelect(workspaceId, c, t)
              close()
            }}
          />
        </AppShell.Navbar>
        <AppShell.Main h="100dvh" style={{ display: 'flex', flexDirection: 'column' }}>
          {threadInMain ? (
            thread
          ) : currentRow ? (
            <ChannelView
                key={currentRow._id}
                channel={{
                  _id: currentRow._id,
                  name: currentRow.name,
                  label,
                  kind: currentRow.kind === 'dm' ? 'dm' : 'channel',
                  topic: currentRow.topic,
                  lastReadAt: currentRow.lastReadAt,
                }}
                menuButton={<Burger opened={opened} onClick={toggle} size="sm" hiddenFrom="sm" aria-label="チャンネル一覧" />}
              />
          ) : (
            <Center flex={1}>
              <Loader />
            </Center>
          )}
        </AppShell.Main>
        <AppShell.Aside>{!threadInMain && thread}</AppShell.Aside>
      </AppShell>
    </WorkspaceContext.Provider>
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
          <Text c="dimmed" size="sm">
            チームに招待されている場合は、ここで作らずに招待リンクを開き直してください。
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
        {preview === undefined || preview?.joined ? (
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
            <Button variant="subtle" color="gray" onClick={() => onDone('')}>
              参加しない
            </Button>
          </Stack>
        )}
      </Card>
    </Center>
  )
}
