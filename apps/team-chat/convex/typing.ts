import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requireChannel } from "./lib";

/** 入力中の表示が消えるまでの時間。クライアントはこれより短い間隔で送り直す */
export const TYPING_TTL_MS = 6000;

export const start = mutation({
  args: { channelId: v.id("channels"), parentId: v.optional(v.id("messages")) },
  handler: async (ctx, { channelId, parentId }) => {
    const { identity, member } = await requireChannel(ctx, channelId);
    const until = Date.now() + TYPING_TTL_MS;
    const existing = await ctx.db
      .query("typing")
      .withIndex("by_channel_user", (q) => q.eq("channelId", channelId).eq("userId", identity.subject))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { until, parentId });
    } else {
      await ctx.db.insert("typing", { channelId, parentId, userId: identity.subject, name: member.name, until });
    }
  },
});

/** 入力中の他の人。期限切れの判定は時刻が進むクライアント側で行う */
export const list = query({
  args: { channelId: v.id("channels") },
  handler: async (ctx, { channelId }) => {
    const { identity } = await requireChannel(ctx, channelId);
    const rows = await ctx.db
      .query("typing")
      .withIndex("by_channel_user", (q) => q.eq("channelId", channelId))
      .collect();
    return rows
      .filter((r) => r.userId !== identity.subject)
      .map((r) => ({ userId: r.userId, name: r.name, parentId: r.parentId, until: r.until }));
  },
});
