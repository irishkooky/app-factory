import { ConvexError } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

export async function requireUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("ログインが必要です");
  return identity;
}

/** ワークスペースのメンバーでなければ例外。メンバー行を返す */
export async function requireMember(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const identity = await requireUser(ctx);
  const member = await ctx.db
    .query("members")
    .withIndex("by_workspace_user", (q) =>
      q.eq("workspaceId", workspaceId).eq("userId", identity.subject),
    )
    .unique();
  if (!member) throw new ConvexError("このワークスペースのメンバーではありません");
  return { identity, member };
}

export function displayName(identity: { name?: string; email?: string; nickname?: string }) {
  return identity.name ?? identity.nickname ?? identity.email ?? "名無し";
}

/** チャンネル名を Slack 風に正規化する（小文字、空白はハイフン） */
export function normalizeChannelName(raw: string) {
  const name = raw.trim().replace(/^#/, "").toLowerCase().replace(/\s+/g, "-");
  if (name.length === 0) throw new ConvexError("チャンネル名を入力してください");
  if (name.length > 40) throw new ConvexError("チャンネル名は40文字までです");
  return name;
}
