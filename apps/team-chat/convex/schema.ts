import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  workspaces: defineTable({
    name: v.string(),
    inviteCode: v.string(),
    createdBy: v.string(),
  }).index("by_invite", ["inviteCode"]),

  members: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.string(),
    name: v.string(),
    imageUrl: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_workspace_user", ["workspaceId", "userId"]),

  channels: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    createdBy: v.string(),
  }).index("by_workspace_name", ["workspaceId", "name"]),

  messages: defineTable({
    channelId: v.id("channels"),
    userId: v.string(),
    authorName: v.string(),
    authorImage: v.optional(v.string()),
    body: v.string(),
  }).index("by_channel", ["channelId"]),
});
