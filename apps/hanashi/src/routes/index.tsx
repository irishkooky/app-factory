import { useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  ActionIcon,
  AppShell,
  Box,
  Burger,
  Button,
  Center,
  Container,
  Group,
  Loader,
  NavLink,
  Paper,
  ScrollArea,
  Select,
  Stack,
  Text,
  Textarea,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { Authenticated, AuthLoading, Unauthenticated, useMutation, useQuery } from 'convex/react'
import { SignInButton, UserButton } from '@clerk/clerk-react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { Markdown } from '../components/Markdown'
import { DEFAULT_MODEL, MODELS, isModelId, type ModelId } from '../lib/models'

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'Hanashi — AI チャット' }] }),
  component: Page,
})

const SUGGESTIONS = [
  '今日の夕飯の献立を3つ提案して',
  'TypeScript の型ガードを例付きで説明して',
  'この文章をもっと丁寧にして: 明日の会議、遅れます',
  '週末に東京で行けるおすすめの散歩コースは？',
]

function Page() {
  return (
    <>
      <AuthLoading>
        <Center h="100dvh">
          <Loader />
        </Center>
      </AuthLoading>
      <Unauthenticated>
        <SignInView />
      </Unauthenticated>
      <Authenticated>
        <ChatPage />
      </Authenticated>
    </>
  )
}

function SignInView() {
  return (
    <Center h="100dvh" p="md">
      <Stack align="center" gap="md" maw={420}>
        <Title order={1}>💬 Hanashi</Title>
        <Text c="dimmed" ta="center">
          AI と気軽に話せるチャットです。会話はアカウントに保存され、どの端末からでも続きができます。
        </Text>
        <SignInButton mode="modal">
          <Button size="md">Googleでログイン</Button>
        </SignInButton>
      </Stack>
    </Center>
  )
}

function ChatPage() {
  const conversations = useQuery(api.chat.listConversations) ?? []
  const [activeId, setActiveId] = useState<Id<'conversations'> | null>(null)
  const messages = useQuery(api.chat.listMessages, activeId ? { conversationId: activeId } : 'skip') ?? []
  const sendMessage = useMutation(api.chat.send)
  const stopMessage = useMutation(api.chat.stop)
  const removeConversation = useMutation(api.chat.remove)
  const [model, setModel] = useState<ModelId>(DEFAULT_MODEL)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [navOpened, { toggle: toggleNav, close: closeNav }] = useDisclosure(false)
  const viewportRef = useRef<HTMLDivElement>(null)

  const last = messages[messages.length - 1]
  const streaming = sending || last?.status === 'streaming'

  useEffect(() => {
    const el = viewportRef.current
    if (el) el.scrollTo({ top: el.scrollHeight })
  }, [messages.length, last?.content])

  function startNew() {
    setActiveId(null)
    setInput('')
    setError(null)
    closeNav()
  }

  function selectConversation(id: Id<'conversations'>, convModel: string) {
    setActiveId(id)
    if (isModelId(convModel)) setModel(convModel)
    setError(null)
    closeNav()
  }

  async function deleteConversation(id: Id<'conversations'>) {
    if (id === activeId) setActiveId(null)
    await removeConversation({ conversationId: id })
  }

  async function send(textArg?: string) {
    const text = (textArg ?? input).trim()
    if (!text || streaming) return
    setInput('')
    setError(null)
    setSending(true)
    try {
      const id = await sendMessage({ conversationId: activeId ?? undefined, text, model })
      setActiveId(id)
    } catch (e) {
      setInput(text)
      setError(e instanceof Error ? e.message.replace(/^.*Uncaught Error: /s, '').split('\n')[0] ?? '送信に失敗しました' : '送信に失敗しました')
    } finally {
      setSending(false)
    }
  }

  function stop() {
    if (activeId) void stopMessage({ conversationId: activeId })
  }

  const waiting = sending || (last?.role === 'assistant' && last.status === 'streaming' && !last.content)

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 260, breakpoint: 'sm', collapsed: { mobile: !navOpened } }}
      padding={0}
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <Burger opened={navOpened} onClick={toggleNav} hiddenFrom="sm" size="sm" aria-label="会話一覧" />
            <Title order={4}>💬 Hanashi</Title>
          </Group>
          <Group gap="sm" wrap="nowrap">
          <Select
            size="xs"
            w={170}
            data={MODELS.map((m) => ({ value: m.value, label: m.label }))}
            value={model}
            onChange={(v) => isModelId(v) && setModel(v)}
            allowDeselect={false}
            aria-label="モデル"
          />
          <UserButton />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm">
        <Button variant="light" fullWidth mb="sm" onClick={startNew}>
          ＋ 新しいチャット
        </Button>
        <ScrollArea style={{ flex: 1 }}>
          <Stack gap={2}>
            {conversations.length === 0 && (
              <Text size="xs" c="dimmed" ta="center" mt="md">
                まだ会話はありません
              </Text>
            )}
            {conversations.map((c) => (
              <Group key={c._id} gap={4} wrap="nowrap">
                <NavLink
                  label={c.title}
                  active={c._id === activeId}
                  onClick={() => selectConversation(c._id, c.model)}
                  style={{ borderRadius: 6, flex: 1, minWidth: 0 }}
                  styles={{ label: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }}
                />
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label={`「${c.title}」を削除`}
                  onClick={() => void deleteConversation(c._id)}
                >
                  ×
                </ActionIcon>
              </Group>
            ))}
          </Stack>
        </ScrollArea>
        <Text size="xs" c="dimmed" mt="sm">
          会話はアカウントに保存されます
        </Text>
      </AppShell.Navbar>

      <AppShell.Main style={{ display: 'flex', flexDirection: 'column', height: '100dvh' }}>
        <ScrollArea viewportRef={viewportRef} style={{ flex: 1 }}>
          <Container size="md" py="lg">
            {messages.length === 0 ? (
              <Stack align="center" gap="md" mt="10vh">
                <Title order={2} ta="center">
                  何でも聞いてください
                </Title>
                <Text c="dimmed" size="sm" ta="center">
                  下の例を押すとすぐに会話が始まります
                </Text>
                <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8, width: '100%' }}>
                  {SUGGESTIONS.map((s) => (
                    <UnstyledButton key={s} onClick={() => send(s)}>
                      <Paper withBorder p="sm" radius="md">
                        <Text size="sm">{s}</Text>
                      </Paper>
                    </UnstyledButton>
                  ))}
                </Box>
              </Stack>
            ) : (
              <Stack gap="md">
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <Group key={m._id} justify="flex-end">
                      <Paper bg="var(--mantine-color-blue-light)" px="md" py="xs" radius="lg" maw="80%">
                        <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                          {m.content}
                        </Text>
                      </Paper>
                    </Group>
                  ) : (
                    <Box key={m._id} data-role="assistant">
                      {m.content ? <Markdown text={m.content} /> : null}
                      {m.status === 'stopped' && (
                        <Text size="xs" c="dimmed">
                          （停止しました）
                        </Text>
                      )}
                    </Box>
                  ),
                )}
                {waiting && <Loader size="sm" type="dots" />}
              </Stack>
            )}
          </Container>
        </ScrollArea>

        <Box py="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
          <Container size="md">
            {error && (
              <Text size="xs" c="red" mb={4}>
                {error}
              </Text>
            )}
            <Textarea
              placeholder="メッセージを入力（Enter で送信、Shift+Enter で改行）"
              autosize
              minRows={1}
              maxRows={8}
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void send()
                }
              }}
              rightSectionWidth={72}
              rightSectionPointerEvents="all"
              rightSection={
                streaming ? (
                  <Button size="compact-sm" variant="light" color="red" onClick={stop}>
                    停止
                  </Button>
                ) : (
                  <Button size="compact-sm" onClick={() => void send()} disabled={!input.trim()}>
                    送信
                  </Button>
                )
              }
              aria-label="メッセージ"
            />
          </Container>
        </Box>
      </AppShell.Main>
    </AppShell>
  )
}
