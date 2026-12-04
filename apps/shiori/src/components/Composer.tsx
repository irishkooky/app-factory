import { useState } from 'react'
import { ActionIcon, Box, Group, Text, Textarea } from '@mantine/core'

export function Composer({
  busy,
  onSend,
  onStop,
  placeholder,
  autoFocus,
}: {
  busy: boolean
  onSend: (text: string) => void
  onStop: () => void
  placeholder: string
  autoFocus?: boolean
}) {
  const [text, setText] = useState('')
  const canSend = !busy && text.trim().length > 0

  const send = () => {
    if (!canSend) return
    onSend(text.trim())
    setText('')
  }

  return (
    <Box className="composer">
      <Textarea
        variant="unstyled"
        autosize
        minRows={1}
        maxRows={10}
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            send()
          }
        }}
        aria-label="メッセージ"
      />
      <Group justify="space-between" mt={6}>
        <Text size="xs" c="dimmed">
          Enter で送信・Shift+Enter で改行
        </Text>
        {busy ? (
          <ActionIcon size="lg" radius="xl" variant="filled" color="dark" onClick={onStop} aria-label="停止">
            ■
          </ActionIcon>
        ) : (
          <ActionIcon size="lg" radius="xl" variant="filled" disabled={!canSend} onClick={send} aria-label="送信">
            ↑
          </ActionIcon>
        )}
      </Group>
    </Box>
  )
}
