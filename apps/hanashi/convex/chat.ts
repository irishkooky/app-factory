import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { toModelId } from "./models";

const MAX_INPUT_CHARS = 32_000;

async function requireUser(ctx: QueryCtx | MutationCtx): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("ログインが必要です");
  return identity.subject;
}

async function ownConversation(ctx: QueryCtx | MutationCtx, id: Id<"conversations">, userId: string) {
  const conv = await ctx.db.get(id);
  if (!conv || conv.userId !== userId) throw new Error("この会話にはアクセスできません");
  return conv;
}

function titleFrom(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 30 ? `${line.slice(0, 30)}…` : line || "新しいチャット";
}

export const listConversations = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    return ctx.db
      .query("conversations")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject))
      .order("desc")
      .take(200);
  },
});

export const listMessages = query({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, { conversationId }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const conv = await ctx.db.get(conversationId);
    if (!conv || conv.userId !== identity.subject) return [];
    return ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
      .collect();
  },
});

export const send = mutation({
  args: {
    conversationId: v.optional(v.id("conversations")),
    text: v.string(),
    model: v.string(),
  },
  handler: async (ctx, { conversationId, text, model }) => {
    const userId = await requireUser(ctx);
    const content = text.trim().slice(0, MAX_INPUT_CHARS);
    if (!content) throw new Error("メッセージを入力してください");
    const modelId = toModelId(model);
    const now = Date.now();

    let convId: Id<"conversations">;
    if (conversationId) {
      await ownConversation(ctx, conversationId, userId);
      const busy = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
        .filter((q) => q.eq(q.field("status"), "streaming"))
        .first();
      if (busy) throw new Error("応答の生成中です");
      convId = conversationId;
      await ctx.db.patch(convId, { model: modelId, updatedAt: now });
    } else {
      convId = await ctx.db.insert("conversations", {
        userId,
        title: titleFrom(content),
        model: modelId,
        updatedAt: now,
      });
    }

    await ctx.db.insert("messages", { conversationId: convId, userId, role: "user", content, status: "done" });
    const assistantId = await ctx.db.insert("messages", {
      conversationId: convId,
      userId,
      role: "assistant",
      content: "",
      status: "streaming",
    });
    await ctx.scheduler.runAfter(0, internal.generate.run, { conversationId: convId, assistantId, model: modelId });
    return convId;
  },
});

export const stop = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, { conversationId }) => {
    const userId = await requireUser(ctx);
    await ownConversation(ctx, conversationId, userId);
    const streaming = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
      .filter((q) => q.eq(q.field("status"), "streaming"))
      .collect();
    for (const m of streaming) await ctx.db.patch(m._id, { status: "stopped" });
  },
});

export const remove = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, { conversationId }) => {
    const userId = await requireUser(ctx);
    await ownConversation(ctx, conversationId, userId);
    const msgs = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
      .collect();
    for (const m of msgs) await ctx.db.delete(m._id);
    await ctx.db.delete(conversationId);
  },
});

// ---- generate アクションから使う内部関数 ----

export const history = internalQuery({
  args: { conversationId: v.id("conversations"), before: v.id("messages") },
  handler: async (ctx, { conversationId, before }) => {
    const msgs = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
      .collect();
    return msgs
      .filter((m) => m._id !== before && m.content.trim() !== "")
      .map((m) => ({ role: m.role, content: m.content }));
  },
});

/** 生成中の本文を書き換える。停止済みなら false を返してアクションに中断させる */
export const write = internalMutation({
  args: {
    messageId: v.id("messages"),
    content: v.string(),
    final: v.optional(v.union(v.literal("done"), v.literal("error"))),
  },
  handler: async (ctx, { messageId, content, final }) => {
    const msg = await ctx.db.get(messageId);
    if (!msg) return false;
    if (msg.status !== "streaming") {
      // 停止後は本文だけ残す
      if (msg.status === "stopped" && content.length > msg.content.length) {
        await ctx.db.patch(messageId, { content });
      }
      return false;
    }
    await ctx.db.patch(messageId, final ? { content, status: final } : { content });
    if (final) await ctx.db.patch(msg.conversationId, { updatedAt: Date.now() });
    return true;
  },
});
