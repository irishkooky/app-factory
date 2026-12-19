import type { ReactNode } from 'react'
import { Anchor, Code, Mark } from '@mantine/core'

const URL_RE = /(https?:\/\/[^\s<>"']+)/g

/**
 * 本文を表示用に変換する。対応する書式は Slack に寄せた最小限:
 * ```コードブロック```、`インラインコード`、*太字*、URL のリンク化、@メンションの強調
 */
export function renderBody(body: string, mentionNames: string[], myName: string | undefined): ReactNode[] {
  const out: ReactNode[] = []
  const parts = body.split(/```/)
  parts.forEach((part, i) => {
    // 閉じていない ``` はそのまま文字として出す
    if (i % 2 === 1 && i < parts.length - 1) {
      out.push(
        <Code key={`b${i}`} block my={4} style={{ whiteSpace: 'pre-wrap' }}>
          {part.replace(/^\n/, '')}
        </Code>,
      )
    } else {
      const text = i % 2 === 1 ? '```' + part : part
      out.push(...renderInline(text, mentionNames, myName, `t${i}`))
    }
  })
  return out
}

function renderInline(text: string, mentionNames: string[], myName: string | undefined, key: string): ReactNode[] {
  return text.split(/(`[^`\n]+`)/).flatMap((seg, i) => {
    if (i % 2 === 1) {
      return [<Code key={`${key}c${i}`}>{seg.slice(1, -1)}</Code>]
    }
    return seg.split(/(\*[^*\n]+\*)/).flatMap((s, j) => {
      const k = `${key}c${i}s${j}`
      if (j % 2 === 1) return [<strong key={k}>{renderLinksAndMentions(s.slice(1, -1), mentionNames, myName, k)}</strong>]
      return renderLinksAndMentions(s, mentionNames, myName, k)
    })
  })
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function renderLinksAndMentions(text: string, mentionNames: string[], myName: string | undefined, key: string) {
  const names = [...new Set(['channel', 'here', '全員', ...mentionNames])]
    .filter((n) => n.length > 0)
    .sort((a, b) => b.length - a.length)
  const mentionRe = new RegExp(`(@(?:${names.map(escapeRe).join('|')}))`, 'g')
  return text.split(URL_RE).flatMap((part, i) => {
    if (i % 2 === 1) {
      return [
        <Anchor key={`${key}u${i}`} href={part} target="_blank" rel="noreferrer" inherit>
          {part}
        </Anchor>,
      ]
    }
    return part.split(mentionRe).map((p, j) => {
      if (j % 2 === 0) return p
      const mine = p === `@${myName}` || p === '@channel' || p === '@here' || p === '@全員'
      return (
        <Mark
          key={`${key}u${i}m${j}`}
          color={mine ? 'yellow' : 'blue'}
          px={2}
          style={{ borderRadius: 4, fontWeight: 600 }}
        >
          {p}
        </Mark>
      )
    })
  })
}

export function dayKey(t: number) {
  const d = new Date(t)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

export function formatDay(t: number) {
  return new Date(t).toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  })
}

export function formatTime(t: number) {
  return new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
}

export function formatDateTime(t: number) {
  const d = new Date(t)
  const sameDay = dayKey(t) === dayKey(Date.now())
  return sameDay
    ? formatTime(t)
    : `${d.getMonth() + 1}/${d.getDate()} ${formatTime(t)}`
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** 同じ人の連投をまとめる間隔 */
export const GROUP_MS = 5 * 60 * 1000
