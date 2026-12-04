import { createFileRoute } from '@tanstack/react-router'
import { handleChat } from '../server/chat'

export const Route = createFileRoute('/api/chat')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { env } = await import('cloudflare:workers')
        const key = Reflect.get(env, 'ANTHROPIC_API_KEY')
        return handleChat(request, typeof key === 'string' && key.trim() ? key.trim() : undefined)
      },
    },
  },
})
