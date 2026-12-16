import { query, mutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { displayName, requireMember } from "./lib";

export const MAX_BODY = 4000;

/** 新しい順にページングして返す。履歴は削除しないので全件さかのぼれる */
export const list = query({
  args: { channelId: v.id("channels"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { channelId, paginationOpts }) => {
    const channel = await ctx.db.get(channelId);
    if (!channel) throw new ConvexError("チャンネルが見つかりません");
    await requireMember(ctx, channel.workspaceId);
    return ctx.db
      .query("messages")
      .withIndex("by_channel", (q) => q.eq("channelId", channelId))
      .order("desc")
      .paginate(paginationOpts);
  },
});

export const send = mutation({
  args: { channelId: v.id("channels"), body: v.string() },
  handler: async (ctx, { channelId, body }) => {
    const channel = await ctx.db.get(channelId);
    if (!channel) throw new ConvexError("チャンネルが見つかりません");
    const { identity, member } = await requireMember(ctx, channel.workspaceId);
    const trimmed = body.trim();
    if (trimmed.length === 0) throw new ConvexError("メッセージを入力してください");
    if (trimmed.length > MAX_BODY) throw new ConvexError(`メッセージは${MAX_BODY}文字までです`);
    return ctx.db.insert("messages", {
      channelId,
      userId: identity.subject,
      authorName: member.name || displayName(identity),
      authorImage: member.imageUrl,
      body: trimmed,
    });
  },
});
