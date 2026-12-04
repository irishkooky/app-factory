import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

const SYSTEM_PROMPT =
  "あなたは親切で有能なアシスタントです。ユーザーの言語で、簡潔かつ正確に答えてください。必要に応じて Markdown（見出し、箇条書き、コードブロック）を使ってください。";
const MAX_HISTORY = 60;
const FLUSH_MS = 150;

export const run = internalAction({
  args: { conversationId: v.id("conversations"), assistantId: v.id("messages"), model: v.string() },
  handler: async (ctx, { conversationId, assistantId, model }) => {
    const write = (content: string, final?: "done" | "error") =>
      ctx.runMutation(internal.chat.write, { messageId: assistantId, content, final });

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      await write("⚠️ サーバーに ANTHROPIC_API_KEY が設定されていません", "error");
      return;
    }

    const history = await ctx.runQuery(internal.chat.history, { conversationId, before: assistantId });
    const messages: Anthropic.Beta.BetaMessageParam[] = history.slice(-MAX_HISTORY);
    while (messages.length > 0 && messages[0]?.role !== "user") messages.shift();

    const workspaceId = process.env.ANTHROPIC_WORKSPACE_ID;
    const client = new Anthropic({
      apiKey,
      defaultHeaders: workspaceId ? { "anthropic-workspace-id": workspaceId } : {},
    });
    // Haiku 5.5 にはサーバー側フォールバックが無いので付けない
    const useFallback = model !== "claude-haiku-5-5";
    const stream = client.beta.messages.stream({
      model,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      output_config: { effort: "low" },
      messages,
      ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });

    let text = "";
    let lastFlush = 0;
    try {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          text += event.delta.text;
          const now = Date.now();
          if (now - lastFlush >= FLUSH_MS) {
            lastFlush = now;
            const keepGoing = await write(text);
            if (!keepGoing) {
              stream.abort();
              return;
            }
          }
        }
      }
      const final = await stream.finalMessage();
      if (final.stop_reason === "refusal") text += "\n\n_（この内容にはお答えできませんでした）_";
      else if (final.stop_reason === "max_tokens") text += "\n\n_（長さの上限に達したため途中で終了しました）_";
      await write(text, "done");
    } catch (error) {
      let message = "応答の生成中にエラーが発生しました";
      if (error instanceof Anthropic.RateLimitError) message = "混み合っています。少し待ってから再送してください";
      else if (error instanceof Anthropic.AuthenticationError) message = "API キーが無効です";
      else if (error instanceof Anthropic.APIError) message = `API エラー（${error.status ?? "不明"}）`;
      await write(`${text}${text ? "\n\n" : ""}⚠️ ${message}`, "error");
    }
  },
});
