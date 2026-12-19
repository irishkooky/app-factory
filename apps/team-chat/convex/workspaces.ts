import { query, mutation, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { ConvexError, v } from "convex/values";
import { displayName, requireMember, requireUser, workspaceMembers } from "./lib";

function newInviteCode() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 自分が参加しているワークスペース */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const memberships = await ctx.db
      .query("members")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject))
      .collect();
    const workspaces = await Promise.all(memberships.map((m) => ctx.db.get(m.workspaceId)));
    return workspaces
      .filter((w) => w !== null)
      .map((w) => ({ _id: w._id, name: w.name }));
  },
});

/** ワークスペースを作り、#general を用意して作成者を参加させる */
export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const identity = await requireUser(ctx);
    const trimmed = name.trim();
    if (trimmed.length === 0) throw new ConvexError("ワークスペース名を入力してください");
    if (trimmed.length > 60) throw new ConvexError("ワークスペース名は60文字までです");
    const workspaceId = await ctx.db.insert("workspaces", {
      name: trimmed,
      inviteCode: newInviteCode(),
      createdBy: identity.subject,
    });
    await ctx.db.insert("members", {
      workspaceId,
      userId: identity.subject,
      name: displayName(identity),
      imageUrl: identity.pictureUrl,
    });
    await ctx.db.insert("channels", { workspaceId, name: "general", createdBy: identity.subject });
    return workspaceId;
  },
});

/** 招待コード（メンバーだけが見られる） */
export const inviteCode = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const workspace = await ctx.db.get(workspaceId);
    return workspace?.inviteCode ?? null;
  },
});

/** 招待コードからワークスペース名を引く（参加前の確認用） */
export const preview = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_invite", (q) => q.eq("inviteCode", code))
      .unique();
    if (!workspace) return null;
    const existing = await ctx.db
      .query("members")
      .withIndex("by_workspace_user", (q) =>
        q.eq("workspaceId", workspace._id).eq("userId", identity.subject),
      )
      .unique();
    return { _id: workspace._id, name: workspace.name, joined: existing !== null };
  },
});

export const join = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const identity = await requireUser(ctx);
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_invite", (q) => q.eq("inviteCode", code))
      .unique();
    if (!workspace) throw new ConvexError("招待リンクが無効です");
    const existing = await ctx.db
      .query("members")
      .withIndex("by_workspace_user", (q) =>
        q.eq("workspaceId", workspace._id).eq("userId", identity.subject),
      )
      .unique();
    if (!existing) {
      await ctx.db.insert("members", {
        workspaceId: workspace._id,
        userId: identity.subject,
        name: displayName(identity),
        imageUrl: identity.pictureUrl,
      });
    }
    return workspace._id;
  },
});

/** 招待リンクを作り直す（古いリンクは使えなくなる） */
export const rotateInvite = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const inviteCode = newInviteCode();
    await ctx.db.patch(workspaceId, { inviteCode });
    return inviteCode;
  },
});

/** メンバー一覧（メンション候補、DM の相手、アバター表示に使う） */
export const members = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await requireMember(ctx, workspaceId);
    const rows = await workspaceMembers(ctx, workspaceId);
    return rows.map((m) => ({ userId: m.userId, name: m.name, imageUrl: m.imageUrl }));
  },
});

export const rename = mutation({
  args: { workspaceId: v.id("workspaces"), name: v.string() },
  handler: async (ctx, { workspaceId, name }) => {
    await requireMember(ctx, workspaceId);
    const trimmed = name.trim();
    if (trimmed.length === 0) throw new ConvexError("ワークスペース名を入力してください");
    if (trimmed.length > 60) throw new ConvexError("ワークスペース名は60文字までです");
    await ctx.db.patch(workspaceId, { name: trimmed });
  },
});

/** ワークスペースから抜ける。最後の1人が抜けたらワークスペースごと消す */
export const leave = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const { member } = await requireMember(ctx, workspaceId);
    await ctx.db.delete(member._id);
    const rest = await ctx.db
      .query("members")
      .withIndex("by_workspace_user", (q) => q.eq("workspaceId", workspaceId))
      .first();
    if (!rest) {
      await ctx.db.delete(workspaceId);
      await ctx.scheduler.runAfter(0, internal.workspaces.purge, { workspaceId });
    }
  },
});

/** 消したワークスペースのチャンネルとメッセージを少しずつ消す */
export const purge = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const channel = await ctx.db
      .query("channels")
      .withIndex("by_workspace_name", (q) => q.eq("workspaceId", workspaceId))
      .first();
    if (!channel) return;
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_channel", (q) => q.eq("channelId", channel._id))
      .take(200);
    for (const m of messages) {
      for (const a of m.attachments ?? []) await ctx.storage.delete(a.storageId);
      await ctx.db.delete(m._id);
    }
    if (messages.length < 200) {
      const typing = await ctx.db
        .query("typing")
        .withIndex("by_channel_user", (q) => q.eq("channelId", channel._id))
        .collect();
      for (const t of typing) await ctx.db.delete(t._id);
      await ctx.db.delete(channel._id);
    }
    await ctx.scheduler.runAfter(0, internal.workspaces.purge, { workspaceId });
  },
});
