import { Button, Center, Stack, Text, Title } from '@mantine/core'
import { SignInButton } from '@clerk/clerk-react'

export function Landing({ joining }: { joining: boolean }) {
  return (
    <Center h="100dvh" p="md">
      <Stack gap="lg" maw={420} align="center" ta="center">
        <Title order={1}>team-chat</Title>
        <Text c="dimmed">
          チャンネルで話せる、チーム向けの小さなチャット。メッセージは消えずに、最初までさかのぼれます。
        </Text>
        {joining && <Text fw={500}>招待リンクから来た場合は、ログインすると参加できます。</Text>}
        <SignInButton mode="modal">
          <Button size="md">Googleでログイン</Button>
        </SignInButton>
      </Stack>
    </Center>
  )
}
