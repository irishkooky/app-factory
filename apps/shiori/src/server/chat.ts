import Anthropic from '@anthropic-ai/sdk'

export const MODEL = 'claude-opus-5-5'

const MAX_MESSAGES = 60
const MAX_TOTAL_CHARS = 120_000
const MAX_INSTRUCTION_CHARS = 4_000

const SYSTEM_PROMPT = `あなたは「しおり」という名前の、落ち着いた読み物のような対話をする AI アシスタントです。
日本語で質問されたら日本語で答えます。結論を先に、必要な分だけ丁寧に書きます。
見出しや箇条書きは内容に必要なときだけ使い、短い質問には短く答えます。

## ノート
ユーザーが後で読み返す・コピーする・保存する価値のあるまとまった成果物（20行を超えるコード、文書、手紙、計画書、HTML ページなど）を作るときは、本文の中に書かず、次の形式の「ノート」として書きます。ノートは画面の横の欄に表示されます。

<note title="短いタイトル" lang="言語">
ここに中身
</note>

- lang はコードなら言語名（python, typescript, html など）、文章なら markdown
- ノートの中身にはコードフェンス（\`\`\`）を付けない
- 既存のノートを直すときは、同じ title で全文を書き直した新しいノートを出す
- ノートの前後には、何を作ったかの短い説明だけを書く
- 短いコード片や一言の答えはノートにせず、普通に本文に書く`

type InMessage = { role: 'user' | 'assistant'; content: string }

function parseBody(raw: unknown): { messages: InMessage[]; instruction: string } | string {
  if (!raw || typeof raw !== 'object') return 'リクエストの形式が正しくありません'
  const body = raw as Record<string, unknown>
  const list = Array.isArray(body.messages) ? body.messages : null
  if (!list || list.length === 0) return 'メッセージがありません'
  if (list.length > MAX_MESSAGES) return `会話が長すぎます（${MAX_MESSAGES}件まで）。新しい会話を始めてください`
  const messages: InMessage[] = []
  let total = 0
  for (const item of list) {
    if (!item || typeof item !== 'object') return 'メッセージの形式が正しくありません'
    const role = (item as Record<string, unknown>).role
    const content = (item as Record<string, unknown>).content
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') {
      return 'メッセージの形式が正しくありません'
    }
    if (content.trim().length === 0) continue
    total += content.length
    messages.push({ role, content })
  }
  if (total > MAX_TOTAL_CHARS) return '会話が長すぎます。新しい会話を始めてください'
  if (messages.length === 0 || messages[0].role !== 'user' || messages[messages.length - 1].role !== 'user') {
    return 'メッセージの順序が正しくありません'
  }
  const instruction = typeof body.instruction === 'string' ? body.instruction.slice(0, MAX_INSTRUCTION_CHARS) : ''
  return { messages, instruction }
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

export async function handleChat(request: Request, apiKey: string | undefined): Promise<Response> {
  if (!apiKey) return jsonError(500, 'サーバーに ANTHROPIC_API_KEY が設定されていません')

  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return jsonError(400, 'リクエストの形式が正しくありません')
  }
  const parsed = parseBody(raw)
  if (typeof parsed === 'string') return jsonError(400, parsed)

  const system = parsed.instruction.trim()
    ? `${SYSTEM_PROMPT}\n\n## この棚のメモ（ユーザーが設定した前提）\n${parsed.instruction.trim()}`
    : SYSTEM_PROMPT

  const client = new Anthropic({ apiKey })
  const encoder = new TextEncoder()

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const stream = client.beta.messages.stream(
        {
          model: MODEL,
          max_tokens: 32000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'medium' },
          system,
          messages: parsed.messages,
        },
        { signal: request.signal },
      )
      try {
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            controller.enqueue(encoder.encode(event.delta.text))
          }
        }
        const final = await stream.finalMessage()
        if (final.stop_reason === 'refusal') {
          controller.enqueue(encoder.encode('\n\n（この内容にはお答えできませんでした）'))
        } else if (final.stop_reason === 'max_tokens') {
          controller.enqueue(encoder.encode('\n\n（長さの上限に達したため、ここで止まりました）'))
        }
      } catch (error) {
        if (request.signal.aborted) {
          // 利用者が停止した
        } else if (error instanceof Anthropic.RateLimitError) {
          controller.enqueue(encoder.encode('\n\n（混み合っています。少し待ってからもう一度お試しください）'))
        } else if (error instanceof Anthropic.AuthenticationError) {
          controller.enqueue(encoder.encode('\n\n（API キーが無効です）'))
        } else if (error instanceof Anthropic.APIError) {
          controller.enqueue(encoder.encode(`\n\n（応答の途中でエラーが起きました: ${error.status ?? ''}）`))
        } else {
          controller.enqueue(encoder.encode('\n\n（応答の途中でエラーが起きました）'))
        }
      } finally {
        try {
          controller.close()
        } catch {
          // すでに閉じている
        }
      }
    },
  })

  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}
