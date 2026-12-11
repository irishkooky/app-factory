import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  Badge,
  Box,
  Burger,
  Button,
  Drawer,
  Group,
  Popover,
  Stack,
  Text,
  Textarea,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { Composer } from '../components/Composer'
import { MessageView } from '../components/MessageView'
import { NotePanel } from '../components/NotePanel'
import { Sidebar } from '../components/Sidebar'
import { notesOf, type Note } from '../lib/notes'
import { newId, titleFrom, useLibrary, type ChatMessage, type Conversation } from '../lib/store'

export const Route = createFileRoute('/')({
  component: Home,
})

const SUGGESTIONS = [
  '雨の日に読みたい短いエッセイを書いて',
  'TODO リストの HTML ページを作って',
  '来週の旅行の持ち物リストを作りたい',
  'Python で CSV を集計するスクリプトを書いて',
]

function greeting(): string {
  const h = new Date().getHours()
  if (h < 5) return '夜更かしですね'
  if (h < 11) return 'おはようございます'
  if (h < 18) return 'こんにちは'
  return 'こんばんは'
}

function Home() {
  const { library, update } = useLibrary()
  const [activeShelfId, setActiveShelfId] = useState<string | null>(null)
  const [activeConvId, setActiveConvId] = useState<string | null>(null)
  const [busyConvId, setBusyConvId] = useState<string | null>(null)
  const [noteKey, setNoteKey] = useState<string | null>(null)
  const [navOpen, setNavOpen] = useState(false)
  const [hello, setHello] = useState('ようこそ')
  const abortRef = useRef<AbortController | null>(null)
  const seenNotesRef = useRef<Set<string>>(new Set())
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)
  const narrow = useMediaQuery('(max-width: 900px)') ?? false

  useEffect(() => setHello(greeting()), [])

  const conv = library.conversations.find((c) => c.id === activeConvId) ?? null
  const shelf = library.shelves.find((s) => s.id === (conv ? conv.shelfId : activeShelfId)) ?? null
  const busy = busyConvId !== null
  const streamingHere = busy && busyConvId === activeConvId

  const notes: Note[] = useMemo(
    () => (conv ? conv.messages.flatMap((m, i) => (m.role === 'assistant' ? notesOf(m.content, i) : [])) : []),
    [conv],
  )
  const note = notes.find((n) => n.key === noteKey) ?? null
  const versions = note ? notes.filter((n) => n.title === note.title) : []

  // 生成中に新しいノートが現れたら横の欄で開く
  useEffect(() => {
    if (!streamingHere) return
    for (const n of notes) {
      if (!seenNotesRef.current.has(n.key)) {
        seenNotesRef.current.add(n.key)
        setNoteKey(n.key)
      }
    }
  }, [notes, streamingHere])

  // 下端にいるときだけ自動で追従する
  useEffect(() => {
    const el = scrollRef.current
    if (el && stickRef.current) el.scrollTop = el.scrollHeight
  }, [conv?.messages])

  const setMessages = (id: string, fn: (prev: ChatMessage[]) => ChatMessage[]) =>
    update((lib) => ({
      ...lib,
      conversations: lib.conversations.map((c) =>
        c.id === id ? { ...c, messages: fn(c.messages), updatedAt: Date.now() } : c,
      ),
    }))

  const send = async (text: string) => {
    if (busy) return
    let id = activeConvId
    let history: ChatMessage[]
    const replyIndex = conv ? conv.messages.length + 1 : 1
    const shelfId = conv ? conv.shelfId : activeShelfId
    if (!conv || !id) {
      id = newId()
      const created: Conversation = {
        id,
        shelfId,
        title: titleFrom(text),
        messages: [
          { role: 'user', content: text },
          { role: 'assistant', content: '' },
        ],
        updatedAt: Date.now(),
      }
      history = [{ role: 'user', content: text }]
      update((lib) => ({ ...lib, conversations: [created, ...lib.conversations] }))
      setActiveConvId(id)
      setNoteKey(null)
      seenNotesRef.current = new Set()
    } else {
      history = [...conv.messages.filter((m) => m.content.trim()), { role: 'user', content: text }]
      setMessages(id, (prev) => [...prev, { role: 'user', content: text }, { role: 'assistant', content: '' }])
      seenNotesRef.current = new Set(notes.map((n) => n.key))
    }
    stickRef.current = true
    const convId = id
    const instruction = library.shelves.find((s) => s.id === shelfId)?.instruction ?? ''

    const controller = new AbortController()
    abortRef.current = controller
    setBusyConvId(convId)
    const setLast = (content: string) =>
      setMessages(convId, (prev) => {
        const next = prev.slice()
        next[next.length - 1] = { role: 'assistant', content }
        return next
      })

    let acc = ''
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: history, instruction }),
        signal: controller.signal,
      })
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        setLast(`（${data?.error ?? `エラーが起きました: HTTP ${res.status}`}）`)
        return
      }
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        acc += decoder.decode(value, { stream: true })
        setLast(acc)
      }
      acc += decoder.decode()
      setLast(acc || '（応答が空でした）')
      // 一度に届いた場合も、この応答の最後のノートを開く
      const made = notesOf(acc, replyIndex)
      if (made.length > 0) setNoteKey(made[made.length - 1].key)
    } catch {
      if (controller.signal.aborted) setLast(acc ? `${acc}\n\n（停止しました）` : '（停止しました）')
      else setLast(acc ? `${acc}\n\n（通信が切れました）` : '（通信できませんでした）')
    } finally {
      abortRef.current = null
      setBusyConvId(null)
    }
  }

  const stop = () => abortRef.current?.abort()

  const newChat = () => {
    setActiveConvId(null)
    setNoteKey(null)
    setNavOpen(false)
  }

  const sidebar = (
    <Sidebar
      shelves={library.shelves}
      conversations={library.conversations}
      activeShelfId={activeShelfId}
      activeConvId={activeConvId}
      onNewChat={newChat}
      onSelectShelf={(id) => {
        setActiveShelfId(id)
        setActiveConvId(null)
        setNoteKey(null)
      }}
      onCreateShelf={(name) => {
        const id = newId()
        update((lib) => ({ ...lib, shelves: [...lib.shelves, { id, name, instruction: '', createdAt: Date.now() }] }))
        setActiveShelfId(id)
        setActiveConvId(null)
        setNoteKey(null)
      }}
      onDeleteShelf={(id) => {
        update((lib) => ({
          shelves: lib.shelves.filter((s) => s.id !== id),
          conversations: lib.conversations.map((c) => (c.shelfId === id ? { ...c, shelfId: null } : c)),
        }))
        if (activeShelfId === id) setActiveShelfId(null)
      }}
      onSelectConv={(id) => {
        setActiveConvId(id)
        setNoteKey(null)
        setNavOpen(false)
        stickRef.current = true
      }}
      onMoveConv={(id, shelfId) =>
        update((lib) => ({
          ...lib,
          conversations: lib.conversations.map((c) => (c.id === id ? { ...c, shelfId } : c)),
        }))
      }
      onDeleteConv={(id) => {
        if (busyConvId === id) stop()
        update((lib) => ({ ...lib, conversations: lib.conversations.filter((c) => c.id !== id) }))
        if (activeConvId === id) newChat()
      }}
    />
  )

  const shelfMemo = shelf && (
    <Popover width={340} position="bottom-start" shadow="md" withinPortal>
      <Popover.Target>
        <UnstyledButton className="shelf-chip">
          <span>棚: {shelf.name}</span>
          <Text span size="xs" c="dimmed">
            {shelf.instruction ? '・メモあり' : '・メモを書く'}
          </Text>
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="sm" fw={600} mb={4}>
          棚のメモ
        </Text>
        <Text size="xs" c="dimmed" mb="xs">
          この棚の会話すべてで、しおりが前提として読みます。
        </Text>
        <Textarea
          autosize
          minRows={4}
          maxRows={12}
          placeholder="例: 小学生向けの読み物を書いている。やさしい言葉で、ふりがなは不要。"
          value={shelf.instruction}
          onChange={(e) => {
            const value = e.currentTarget.value
            update((lib) => ({
              ...lib,
              shelves: lib.shelves.map((s) => (s.id === shelf.id ? { ...s, instruction: value } : s)),
            }))
          }}
        />
      </Popover.Dropdown>
    </Popover>
  )

  const panelOpen = note !== null
  const notePanel = note && (
    <NotePanel note={note} versions={versions} onSelect={setNoteKey} onClose={() => setNoteKey(null)} />
  )

  return (
    <Box className="shell">
      {!narrow && sidebar}
      {narrow && (
        <Drawer opened={navOpen} onClose={() => setNavOpen(false)} size={290} padding={0} withCloseButton={false}>
          {sidebar}
        </Drawer>
      )}

      <Box className="main">
        <Group className="topbar" justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
            {narrow && <Burger size="sm" opened={navOpen} onClick={() => setNavOpen((o) => !o)} aria-label="メニュー" />}
            <Text fw={500} truncate="end" style={{ minWidth: 0 }}>
              {conv ? conv.title : ''}
            </Text>
            {shelfMemo}
          </Group>
          {notes.length > 0 && !panelOpen && (
            <Button size="xs" variant="default" onClick={() => setNoteKey(notes[notes.length - 1].key)}>
              ノート {notes.length}
            </Button>
          )}
        </Group>

        {conv ? (
          <>
            <Box
              ref={scrollRef}
              className="thread"
              onScroll={(e) => {
                const el = e.currentTarget
                stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
              }}
            >
              <Stack className="column" gap="xl">
                {conv.messages.map((m, i) => (
                  <MessageView
                    key={i}
                    message={m}
                    index={i}
                    streaming={streamingHere && i === conv.messages.length - 1}
                    activeNoteKey={noteKey}
                    onOpenNote={setNoteKey}
                  />
                ))}
              </Stack>
            </Box>
            <Box className="column composer-wrap">
              <Composer busy={busy} onSend={send} onStop={stop} placeholder="続けて話す…" />
            </Box>
          </>
        ) : (
          <Box className="empty">
            <Stack className="column" gap="lg">
              <Box ta="center">
                <span className="mark mark-lg" aria-hidden />
                <Title order={1} className="hello">
                  {hello}。{shelf ? `「${shelf.name}」の続きをしましょう` : '何を書きましょう'}
                </Title>
              </Box>
              <Composer busy={busy} onSend={send} onStop={stop} placeholder="しおりに話しかける…" autoFocus />
              <Group gap="xs" justify="center">
                {SUGGESTIONS.map((s) => (
                  <Badge
                    key={s}
                    component="button"
                    variant="outline"
                    color="gray"
                    tt="none"
                    size="lg"
                    radius="xl"
                    className="suggestion"
                    onClick={() => send(s)}
                  >
                    {s}
                  </Badge>
                ))}
              </Group>
            </Stack>
          </Box>
        )}
      </Box>

      {panelOpen && !narrow && notePanel}
      {narrow && (
        <Drawer
          opened={panelOpen}
          onClose={() => setNoteKey(null)}
          position="bottom"
          size="92%"
          padding={0}
          withCloseButton={false}
        >
          {notePanel}
        </Drawer>
      )}
    </Box>
  )
}
