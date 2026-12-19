import { query, mutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { normalizeChannelName, requireChannel, requireMember } from "./lib";

/** 未読数はこの件数で打ち止めにする（表示は 99+） */
const UNREAD_CAP = 100;

/** 公開チャンネル一覧（DM は含まない） */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const rows = await ctx.db
      .query("channels")
      .withIndex("by_workspace_name", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    return rows.filter((c) => c.kind !== "dm");
  },
});

/**
 * サイドバー用。公開チャンネルと自分の DM を、未読数とメンション数つきで返す。
 * 未読は自分以外のトップレベル投稿、メンションは返信も含めて数える
 */
export const sidebar = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const { identity, member } = await requireMember(ctx, workspaceId);
    const me = identity.subject;
    const all = await ctx.db
      .query("channels")
      .withIndex("by_workspace_name", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    const visible = all.filter((c) => c.kind !== "dm" || (c.memberIds ?? []).includes(me));

    const rows = await Promise.all(
      visible.map(async (c) => {
        const read = await ctx.db
          .query("reads")
          .withIndex("by_user_channel", (q) => q.eq("userId", me).eq("channelId", c._id))
          .unique();
        // 既読の記録が無ければ、参加した時点までを既読とみなす
        const lastReadAt = read?.lastReadAt ?? member._creationTime;
        let unread = 0;
        let mentions = 0;
        if ((c.lastMessageAt ?? Infinity) > lastReadAt) {
          const fresh = await ctx.db
            .query("messages")
            .withIndex("by_channel", (q) => q.eq("channelId", c._id).gt("_creationTime", lastReadAt))
            .take(UNREAD_CAP);
          for (const m of fresh) {
            if (m.userId === me || m.deleted) continue;
            if (!m.parentId) unread++;
            if (m.mentionsAll || (m.mentions ?? []).includes(me) || (c.kind === "dm" && !m.parentId)) {
              mentions++;
            }
          }
        }
        return {
          _id: c._id,
          name: c.name,
          kind: c.kind ?? "channel",
          topic: c.topic,
          memberIds: c.memberIds,
          lastMessageAt: c.lastMessageAt,
          lastReadAt,
          unread,
          mentions,
        };
      }),
    );
    return rows;
  },
});

export const create = mutation({
  args: { workspaceId: v.id("workspaces"), name: v.string() },
  handler: async (ctx, { workspaceId, name }) => {
    const { identity } = await requireMember(ctx, workspaceId);
    const normalized = normalizeChannelName(name);
    const existing = await ctx.db
      .query("channels")
      .withIndex("by_workspace_name", (q) =>
        q.eq("workspaceId", workspaceId).eq("name", normalized),
      )
      .unique();
    if (existing) return existing._id;
    return ctx.db.insert("channels", { workspaceId, name: normalized, createdBy: identity.subject });
  },
});

export const rename = mutation({
  args: { channelId: v.id("channels"), name: v.string() },
  handler: async (ctx, { channelId, name }) => {
    const { channel } = await requireChannel(ctx, channelId);
    if (channel.kind === "dm") throw new ConvexError("DMの名前は変えられません");
    const normalized = normalizeChannelName(name);
    if (normalized === channel.name) return;
    const clash = await ctx.db
      .query("channels")
      .withIndex("by_workspace_name", (q) =>
        q.eq("workspaceId", channel.workspaceId).eq("name", normalized),
      )
      .unique();
    if (clash) throw new ConvexError(`#${normalized} はすでにあります`);
    await ctx.db.patch(channelId, { name: normalized });
  },
});

export const setTopic = mutation({
  args: { channelId: v.id("channels"), topic: v.string() },
  handler: async (ctx, { channelId, topic }) => {
    await requireChannel(ctx, channelId);
    const trimmed = topic.trim();
    if (trimmed.length > 200) throw new ConvexError("トピックは200文字までです");
    await ctx.db.patch(channelId, { topic: trimmed || undefined });
  },
});

/** 相手との DM を開く（無ければ作る）。自分自身を選ぶとメモ用の DM になる */
export const openDm = mutation({
  args: { workspaceId: v.id("workspaces"), userId: v.string() },
  handler: async (ctx, { workspaceId, userId }) => {
    const { identity } = await requireMember(ctx, workspaceId);
    const other = await ctx.db
      .query("members")
      .withIndex("by_workspace_user", (q) => q.eq("workspaceId", workspaceId).eq("userId", userId))
      .unique();
    if (!other) throw new ConvexError("相手がこのワークスペースにいません");
    const memberIds = [...new Set([identity.subject, userId])].sort();
    const dmKey = memberIds.join(",");
    const existing = await ctx.db
      .query("channels")
      .withIndex("by_workspace_dm", (q) => q.eq("workspaceId", workspaceId).eq("dmKey", dmKey))
      .unique();
    if (existing) return existing._id;
    return ctx.db.insert("channels", {
      workspaceId,
      name: `dm:${dmKey}`,
      createdBy: identity.subject,
      kind: "dm",
      memberIds,
      dmKey,
    });
  },
});

/** 今の時点までを既読にする */
export const markRead = mutation({
  args: { channelId: v.id("channels") },
  handler: async (ctx, { channelId }) => {
    const { identity } = await requireChannel(ctx, channelId);
    const read = await ctx.db
      .query("reads")
      .withIndex("by_user_channel", (q) => q.eq("userId", identity.subject).eq("channelId", channelId))
      .unique();
    const now = Date.now();
    if (read) {
      if (now - read.lastReadAt > 500) await ctx.db.patch(read._id, { lastReadAt: now });
    } else {
      await ctx.db.insert("reads", { userId: identity.subject, channelId, lastReadAt: now });
    }
  },
});
