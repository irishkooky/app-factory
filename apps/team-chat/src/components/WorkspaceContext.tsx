import { createContext, useContext } from 'react'
import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'

export type Member = FunctionReturnType<typeof api.workspaces.members>[number]
export type Message = NonNullable<FunctionReturnType<typeof api.messages.thread>>['parent']

export type WorkspaceCtx = {
  workspaceId: Id<'workspaces'>
  me: string
  members: Member[]
  memberById: Map<string, Member>
  openThread: (parentId: Id<'messages'>) => void
}

export const WorkspaceContext = createContext<WorkspaceCtx | null>(null)

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('WorkspaceContext がありません')
  return ctx
}

/** DM の表示名（相手の名前。自分だけなら「メモ」） */
export function dmLabel(memberIds: string[] | undefined, me: string, memberById: Map<string, Member>) {
  const others = (memberIds ?? []).filter((u) => u !== me)
  if (others.length === 0) return `${memberById.get(me)?.name ?? '自分'}（メモ）`
  return others.map((u) => memberById.get(u)?.name ?? '退出したメンバー').join(', ')
}
