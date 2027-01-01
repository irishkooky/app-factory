import { useEffect, useRef } from 'react'
import { Box, Text, UnstyledButton } from '@mantine/core'
import { colorOf } from '../game/colors'
import type { Player, PlayerId } from '../game/types'

const TIMEOUT_MS = 20_000

// 縦持ちスマホで円がなるべく大きくなるよう、列数は控えめに増やす
function columnsFor(count: number): number {
  if (count <= 2) return 1
  if (count <= 8) return 2
  if (count <= 15) return 3
  return 4
}

type OracleScreenProps = {
  players: Player[]
  promptText: string
  onPlayerSelected: (playerId: PlayerId) => void
  onTimeout: () => void
  onAdultPick: () => void
  onBack: () => void
}

export function OracleScreen({
  players,
  promptText,
  onPlayerSelected,
  onTimeout,
  onAdultPick,
  onBack,
}: OracleScreenProps) {
  // 最初の1タッチ以降を完全に無視するロックフラグ。state は非同期更新なので使えない。
  const lockRef = useRef(false)
  const onTimeoutRef = useRef(onTimeout)
  useEffect(() => {
    onTimeoutRef.current = onTimeout
  }, [onTimeout])

  useEffect(() => {
    lockRef.current = false
    const timer = setTimeout(() => {
      if (lockRef.current) return
      lockRef.current = true
      onTimeoutRef.current()
    }, TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [])

  const handlePointerDown = (playerId: PlayerId) => {
    if (lockRef.current) return
    lockRef.current = true
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(60)
    }
    onPlayerSelected(playerId)
  }

  const handleAdultPick = () => {
    if (lockRef.current) return
    lockRef.current = true
    onAdultPick()
  }

  const cols = columnsFor(players.length)
  const rows = Math.max(1, Math.ceil(players.length / cols))

  return (
    <Box style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
      <Box style={{ padding: '8px 12px 4px' }}>
        <UnstyledButton onClick={onBack} style={{ opacity: 0.4 }}>
          <Text size="xs">← もどる</Text>
        </UnstyledButton>
        <Box style={{ textAlign: 'center', marginTop: 2 }}>
          <Text size="sm" c="dimmed">
            {promptText}
          </Text>
          <Text size="xs" c="red.4" mt={2}>
            ⚠️ 口に入れないよう見守ってください
          </Text>
        </Box>
      </Box>

      <Box
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, 1fr)`,
          gridTemplateRows: `repeat(${rows}, 1fr)`,
          placeItems: 'center',
          gap: 8,
          padding: 8,
          touchAction: 'none',
          userSelect: 'none',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        {players.map((player, index) => (
          <button
            key={player.id}
            type="button"
            aria-label="タップして選ぶ"
            onPointerDown={() => handlePointerDown(player.id)}
            className="blob-pulse"
            style={{
              height: '100%',
              width: 'auto',
              maxWidth: '100%',
              aspectRatio: '1',
              borderRadius: '50%',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              background: colorOf(player.colorIndex),
              animationDelay: `${(index % 8) * 0.17}s`,
              touchAction: 'none',
              WebkitTapHighlightColor: 'transparent',
            }}
          />
        ))}
      </Box>

      <Box style={{ textAlign: 'center', padding: '4px 8px 10px' }}>
        <UnstyledButton onClick={handleAdultPick} style={{ opacity: 0.45 }}>
          <Text size="xs">大人が選ぶ</Text>
        </UnstyledButton>
      </Box>
    </Box>
  )
}
