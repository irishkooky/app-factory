import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  conversations: defineTable({
    userId: v.string(),
    title: v.string(),
    model: v.string(),
    updatedAt: v.number(),
  }).index("by_user", ["userId", "updatedAt"]),
  messages: defineTable({
    conversationId: v.id("conversations"),
    userId: v.string(),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    status: v.union(
      v.literal("done"),
      v.literal("streaming"),
      v.literal("stopped"),
      v.literal("error"),
    ),
  }).index("by_conversation", ["conversationId"]),
});
