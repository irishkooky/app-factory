import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const attachmentValidator = v.object({
  storageId: v.id("_storage"),
  name: v.string(),
  contentType: v.optional(v.string()),
  size: v.number(),
});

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
    topic: v.optional(v.string()),
    /** "dm" ならダイレクトメッセージ。未指定は公開チャンネル */
    kind: v.optional(v.literal("dm")),
    /** DM の参加者（userId を昇順に並べたもの） */
    memberIds: v.optional(v.array(v.string())),
    dmKey: v.optional(v.string()),
    lastMessageAt: v.optional(v.number()),
  })
    .index("by_workspace_name", ["workspaceId", "name"])
    .index("by_workspace_dm", ["workspaceId", "dmKey"]),

  messages: defineTable({
    channelId: v.id("channels"),
    userId: v.string(),
    authorName: v.string(),
    authorImage: v.optional(v.string()),
    body: v.string(),
    /** スレッドの返信なら親メッセージ */
    parentId: v.optional(v.id("messages")),
    replyCount: v.optional(v.number()),
    lastReplyAt: v.optional(v.number()),
    replyUserIds: v.optional(v.array(v.string())),
    editedAt: v.optional(v.number()),
    /** 返信が付いたメッセージを消したときだけ残す抜け殻 */
    deleted: v.optional(v.boolean()),
    reactions: v.optional(v.array(v.object({ emoji: v.string(), userIds: v.array(v.string()) }))),
    mentions: v.optional(v.array(v.string())),
    mentionsAll: v.optional(v.boolean()),
    attachments: v.optional(v.array(attachmentValidator)),
    pinnedAt: v.optional(v.number()),
  })
    .index("by_channel", ["channelId"])
    .index("by_channel_parent", ["channelId", "parentId"])
    .index("by_channel_pinned", ["channelId", "pinnedAt"]),

  /** チャンネルごとの既読位置 */
  reads: defineTable({
    userId: v.string(),
    channelId: v.id("channels"),
    lastReadAt: v.number(),
  }).index("by_user_channel", ["userId", "channelId"]),

  /** 入力中の表示。until を過ぎたものはクライアントで無視する */
  typing: defineTable({
    channelId: v.id("channels"),
    parentId: v.optional(v.id("messages")),
    userId: v.string(),
    name: v.string(),
    until: v.number(),
  }).index("by_channel_user", ["channelId", "userId"]),
});
