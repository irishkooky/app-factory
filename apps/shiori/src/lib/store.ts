import { useCallback, useEffect, useState } from 'react'

export type ChatMessage = { role: 'user' | 'assistant'; content: string }

export type Shelf = { id: string; name: string; instruction: string; createdAt: number }

export type Conversation = {
  id: string
  shelfId: string | null
  title: string
  messages: ChatMessage[]
  updatedAt: number
}

export type Library = { shelves: Shelf[]; conversations: Conversation[] }

const KEY = 'shiori:library:v1'
const EMPTY: Library = { shelves: [], conversations: [] }

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

function load(): Library {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return EMPTY
    const data = JSON.parse(raw) as Partial<Library> | null
    return {
      shelves: Array.isArray(data?.shelves) ? data.shelves : [],
      conversations: Array.isArray(data?.conversations) ? data.conversations : [],
    }
  } catch {
    return EMPTY
  }
}

/** 棚と会話を localStorage に保存する。SSR 中は空で始め、マウント後に読み込む */
export function useLibrary() {
  const [library, setLibrary] = useState<Library>(EMPTY)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setLibrary(load())
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    try {
      window.localStorage.setItem(KEY, JSON.stringify(library))
    } catch {
      // 容量超過などは黙って諦める
    }
  }, [library, ready])

  const update = useCallback((fn: (prev: Library) => Library) => setLibrary(fn), [])
  return { library, ready, update }
}

export function titleFrom(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 28 ? `${line.slice(0, 28)}…` : line || '新しい会話'
}
