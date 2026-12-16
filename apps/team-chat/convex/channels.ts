import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { normalizeChannelName, requireMember } from "./lib";

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    return ctx.db
      .query("channels")
      .withIndex("by_workspace_name", (q) => q.eq("workspaceId", workspaceId))
      .collect();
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
