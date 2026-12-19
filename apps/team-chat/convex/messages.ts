import { query, mutation, type QueryCtx, type MutationCtx } from "./_generated/server";
import { ConvexError, v, type Infer } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import type { Doc, Id } from "./_generated/dataModel";
import { displayName, findMentions, requireChannel, requireMember, workspaceMembers } from "./lib";
import { attachmentValidator } from "./schema";

export const MAX_BODY = 4000;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS = 10;
/** リアクションに使える絵文字の長さの上限（結合絵文字を考えて少し余裕を持たせる） */
const MAX_EMOJI_LENGTH = 16;
const SEARCH_SCAN_PER_CHANNEL = 2000;
const SEARCH_LIMIT = 50;

type Attachment = Infer<typeof attachmentValidator>;

/** 添付の URL を付けてクライアントに返す形にする */
async function present(ctx: QueryCtx, m: Doc<"messages">) {
  const attachments = await Promise.all(
    (m.attachments ?? []).map(async (a) => ({ ...a, url: await ctx.storage.getUrl(a.storageId) })),
  );
  return { ...m, attachments };
}

/** トップレベルの投稿を新しい順にページングして返す。返信はスレッドで読む */
export const list = query({
  args: { channelId: v.id("channels"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { channelId, paginationOpts }) => {
    await requireChannel(ctx, channelId);
    const page = await ctx.db
      .query("messages")
      .withIndex("by_channel_parent", (q) => q.eq("channelId", channelId).eq("parentId", undefined))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: await Promise.all(page.page.map((m) => present(ctx, m))) };
  },
});

/** スレッド: 親メッセージと返信（古い順） */
export const thread = query({
  args: { parentId: v.id("messages") },
  handler: async (ctx, { parentId }) => {
    const parent = await ctx.db.get(parentId);
    if (!parent) return null;
    await requireChannel(ctx, parent.channelId);
    const replies = await ctx.db
      .query("messages")
      .withIndex("by_channel_parent", (q) => q.eq("channelId", parent.channelId).eq("parentId", parentId))
      .take(1000);
    return {
      parent: await present(ctx, parent),
      replies: await Promise.all(replies.map((m) => present(ctx, m))),
    };
  },
});

export const pinned = query({
  args: { channelId: v.id("channels") },
  handler: async (ctx, { channelId }) => {
    await requireChannel(ctx, channelId);
    const rows = await ctx.db
      .query("messages")
      .withIndex("by_channel_pinned", (q) => q.eq("channelId", channelId).gt("pinnedAt", 0))
      .order("desc")
      .take(100);
    return Promise.all(rows.map((m) => present(ctx, m)));
  },
});

function checkBody(body: string, hasAttachments: boolean) {
  const trimmed = body.trim();
  if (trimmed.length === 0 && !hasAttachments) throw new ConvexError("メッセージを入力してください");
  if (trimmed.length > MAX_BODY) throw new ConvexError(`メッセージは${MAX_BODY}文字までです`);
  return trimmed;
}

async function checkAttachments(ctx: MutationCtx, attachments: Attachment[]) {
  if (attachments.length > MAX_ATTACHMENTS) {
    throw new ConvexError(`添付は${MAX_ATTACHMENTS}個までです`);
  }
  for (const a of attachments) {
    const meta = await ctx.db.system.get(a.storageId);
    if (!meta) throw new ConvexError("添付ファイルが見つかりません");
    if (meta.size > MAX_FILE_BYTES) {
      await ctx.storage.delete(a.storageId);
      throw new ConvexError("ファイルは10MBまでです");
    }
  }
  return attachments.map((a) => ({ ...a, name: a.name.slice(0, 200) }));
}

export const send = mutation({
  args: {
    channelId: v.id("channels"),
    body: v.string(),
    parentId: v.optional(v.id("messages")),
    attachments: v.optional(v.array(attachmentValidator)),
  },
  handler: async (ctx, { channelId, body, parentId, attachments }) => {
    const { channel, identity, member } = await requireChannel(ctx, channelId);
    const files = await checkAttachments(ctx, attachments ?? []);
    const trimmed = checkBody(body, files.length > 0);

    let parent: Doc<"messages"> | null = null;
    if (parentId) {
      parent = await ctx.db.get(parentId);
      if (!parent || parent.channelId !== channelId) throw new ConvexError("返信先が見つかりません");
      if (parent.parentId) throw new ConvexError("返信には返信できません");
    }

    const { mentions, mentionsAll } = findMentions(trimmed, await workspaceMembers(ctx, channel.workspaceId));
    const id = await ctx.db.insert("messages", {
      channelId,
      userId: identity.subject,
      authorName: member.name || displayName(identity),
      authorImage: member.imageUrl,
      body: trimmed,
      parentId,
      mentions: mentions.length > 0 ? mentions : undefined,
      mentionsAll: mentionsAll || undefined,
      attachments: files.length > 0 ? files : undefined,
    });

    const now = Date.now();
    await ctx.db.patch(channelId, { lastMessageAt: now });
    if (parent) {
      const replyUserIds = [identity.subject, ...(parent.replyUserIds ?? []).filter((u) => u !== identity.subject)];
      await ctx.db.patch(parent._id, {
        replyCount: (parent.replyCount ?? 0) + 1,
        lastReplyAt: now,
        replyUserIds: replyUserIds.slice(0, 5),
      });
    }

    // 送った人は入力中ではなくなる
    const typing = await ctx.db
      .query("typing")
      .withIndex("by_channel_user", (q) => q.eq("channelId", channelId).eq("userId", identity.subject))
      .unique();
    if (typing) await ctx.db.delete(typing._id);
    return id;
  },
});

async function requireOwnMessage(ctx: MutationCtx, messageId: Id<"messages">) {
  const message = await ctx.db.get(messageId);
  if (!message || message.deleted) throw new ConvexError("メッセージが見つかりません");
  const { channel, identity } = await requireChannel(ctx, message.channelId);
  if (message.userId !== identity.subject) throw new ConvexError("自分のメッセージだけ操作できます");
  return { message, channel };
}

export const edit = mutation({
  args: { messageId: v.id("messages"), body: v.string() },
  handler: async (ctx, { messageId, body }) => {
    const { message, channel } = await requireOwnMessage(ctx, messageId);
    const trimmed = checkBody(body, (message.attachments ?? []).length > 0);
    if (trimmed === message.body) return;
    const { mentions, mentionsAll } = findMentions(trimmed, await workspaceMembers(ctx, channel.workspaceId));
    await ctx.db.patch(messageId, {
      body: trimmed,
      editedAt: Date.now(),
      mentions: mentions.length > 0 ? mentions : undefined,
      mentionsAll: mentionsAll || undefined,
    });
  },
});

/** 消す。返信が付いているメッセージはスレッドを残すため抜け殻にする */
export const remove = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, { messageId }) => {
    const { message } = await requireOwnMessage(ctx, messageId);
    for (const a of message.attachments ?? []) await ctx.storage.delete(a.storageId);
    if ((message.replyCount ?? 0) > 0) {
      await ctx.db.patch(messageId, {
        deleted: true,
        body: "",
        attachments: undefined,
        reactions: undefined,
        mentions: undefined,
        mentionsAll: undefined,
        pinnedAt: undefined,
      });
      return;
    }
    await ctx.db.delete(messageId);
    if (message.parentId) {
      const parent = await ctx.db.get(message.parentId);
      if (parent) {
        const replyCount = Math.max(0, (parent.replyCount ?? 1) - 1);
        if (replyCount === 0 && parent.deleted) {
          await ctx.db.delete(parent._id);
        } else {
          await ctx.db.patch(parent._id, { replyCount });
        }
      }
    }
  },
});

/** リアクションを付ける / 外す（同じ絵文字をもう一度押すと外れる） */
export const toggleReaction = mutation({
  args: { messageId: v.id("messages"), emoji: v.string() },
  handler: async (ctx, { messageId, emoji }) => {
    const message = await ctx.db.get(messageId);
    if (!message || message.deleted) throw new ConvexError("メッセージが見つかりません");
    const { identity } = await requireChannel(ctx, message.channelId);
    const e = emoji.trim();
    if (e.length === 0 || e.length > MAX_EMOJI_LENGTH) throw new ConvexError("絵文字が正しくありません");
    const me = identity.subject;
    const reactions = (message.reactions ?? []).map((r) => ({ ...r, userIds: [...r.userIds] }));
    const found = reactions.find((r) => r.emoji === e);
    if (!found) {
      if (reactions.length >= 30) throw new ConvexError("リアクションの種類が多すぎます");
      reactions.push({ emoji: e, userIds: [me] });
    } else if (found.userIds.includes(me)) {
      found.userIds = found.userIds.filter((u) => u !== me);
    } else {
      found.userIds.push(me);
    }
    const next = reactions.filter((r) => r.userIds.length > 0);
    await ctx.db.patch(messageId, { reactions: next.length > 0 ? next : undefined });
  },
});

export const togglePin = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, { messageId }) => {
    const message = await ctx.db.get(messageId);
    if (!message || message.deleted) throw new ConvexError("メッセージが見つかりません");
    await requireChannel(ctx, message.channelId);
    await ctx.db.patch(messageId, { pinnedAt: message.pinnedAt ? undefined : Date.now() });
  },
});

export const generateUploadUrl = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    return ctx.storage.generateUploadUrl();
  },
});

/**
 * ワークスペース内の検索。日本語は単語に区切れないので全文索引は使わず、
 * 見られるチャンネルの新しい順に部分一致で探す
 */
export const search = query({
  args: { workspaceId: v.id("workspaces"), text: v.string() },
  handler: async (ctx, { workspaceId, text }) => {
    const { identity } = await requireMember(ctx, workspaceId);
    const needle = text.trim().toLowerCase();
    if (needle.length === 0) return [];
    const channels = (
      await ctx.db
        .query("channels")
        .withIndex("by_workspace_name", (q) => q.eq("workspaceId", workspaceId))
        .collect()
    ).filter((c) => c.kind !== "dm" || (c.memberIds ?? []).includes(identity.subject));

    const hits: (Doc<"messages"> & { channelName: string; channelKind: string })[] = [];
    for (const c of channels) {
      let n = 0;
      for await (const m of ctx.db
        .query("messages")
        .withIndex("by_channel", (q) => q.eq("channelId", c._id))
        .order("desc")) {
        if (++n > SEARCH_SCAN_PER_CHANNEL) break;
        if (m.deleted) continue;
        const haystack = `${m.body}\n${(m.attachments ?? []).map((a) => a.name).join("\n")}`.toLowerCase();
        if (haystack.includes(needle)) {
          hits.push({ ...m, channelName: c.name, channelKind: c.kind ?? "channel" });
        }
      }
    }
    hits.sort((a, b) => b._creationTime - a._creationTime);
    return hits.slice(0, SEARCH_LIMIT);
  },
});
