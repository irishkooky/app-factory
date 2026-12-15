/// <reference types="vite/client" />
import { convexTest } from 'convex-test'
import { describe, expect, test } from 'vitest'
import schema from './schema'
import { api } from './_generated/api'

const modules = import.meta.glob('./**/*.ts')

const alice = { subject: 'user_alice', name: 'Alice' }
const bob = { subject: 'user_bob', name: 'Bob' }

async function setup() {
  const t = convexTest(schema, modules)
  const asAlice = t.withIdentity(alice)
  const asBob = t.withIdentity(bob)
  const workspaceId = await asAlice.mutation(api.workspaces.create, { name: '開発チーム' })
  const channels = await asAlice.query(api.channels.list, { workspaceId })
  return { t, asAlice, asBob, workspaceId, general: channels[0]._id, channels }
}

const firstPage = { numItems: 50, cursor: null }

describe('workspaces', () => {
  test('作ると #general ができて作成者が参加している', async () => {
    const { asAlice, channels } = await setup()
    expect(channels.map((c) => c.name)).toEqual(['general'])
    const mine = await asAlice.query(api.workspaces.listMine, {})
    expect(mine.map((w) => w.name)).toEqual(['開発チーム'])
  })

  test('招待コードで参加でき、二重参加しない', async () => {
    const { asAlice, asBob, workspaceId } = await setup()
    const code = await asAlice.query(api.workspaces.inviteCode, { workspaceId })
    expect(code).toMatch(/^[0-9a-f]{24}$/)

    expect(await asBob.query(api.workspaces.preview, { code: code! })).toMatchObject({
      name: '開発チーム',
      joined: false,
    })
    await asBob.mutation(api.workspaces.join, { code: code! })
    await asBob.mutation(api.workspaces.join, { code: code! })
    expect(await asBob.query(api.workspaces.listMine, {})).toHaveLength(1)
    expect(await asBob.query(api.workspaces.preview, { code: code! })).toMatchObject({ joined: true })
  })

  test('招待コードを作り直すと古いコードは使えない', async () => {
    const { asAlice, asBob, workspaceId } = await setup()
    const old = await asAlice.query(api.workspaces.inviteCode, { workspaceId })
    await asAlice.mutation(api.workspaces.rotateInvite, { workspaceId })
    expect(await asBob.query(api.workspaces.preview, { code: old! })).toBeNull()
    await expect(asBob.mutation(api.workspaces.join, { code: old! })).rejects.toThrow('招待リンクが無効です')
  })

  test('メンバー以外は招待コードを見られない', async () => {
    const { asBob, workspaceId } = await setup()
    await expect(asBob.query(api.workspaces.inviteCode, { workspaceId })).rejects.toThrow(
      'メンバーではありません',
    )
  })
})

describe('channels', () => {
  test('名前は正規化され、同名は既存を返す', async () => {
    const { asAlice, workspaceId } = await setup()
    const a = await asAlice.mutation(api.channels.create, { workspaceId, name: ' #Random Talk ' })
    const b = await asAlice.mutation(api.channels.create, { workspaceId, name: 'random-talk' })
    expect(a).toEqual(b)
    const names = (await asAlice.query(api.channels.list, { workspaceId })).map((c) => c.name)
    expect(names).toEqual(['general', 'random-talk'])
  })

  test('メンバー以外はチャンネルを見られず作れない', async () => {
    const { asBob, workspaceId } = await setup()
    await expect(asBob.query(api.channels.list, { workspaceId })).rejects.toThrow()
    await expect(asBob.mutation(api.channels.create, { workspaceId, name: 'x' })).rejects.toThrow()
  })
})

describe('messages', () => {
  test('送ったメッセージが新しい順に返り、名前が入る', async () => {
    const { asAlice, general } = await setup()
    await asAlice.mutation(api.messages.send, { channelId: general, body: 'おはよう' })
    await asAlice.mutation(api.messages.send, { channelId: general, body: '  今日もよろしく  ' })
    const page = await asAlice.query(api.messages.list, { channelId: general, paginationOpts: firstPage })
    expect(page.page.map((m) => m.body)).toEqual(['今日もよろしく', 'おはよう'])
    expect(page.page[0].authorName).toBe('Alice')
  })

  test('履歴は消えず、ページをたどって全件読める', async () => {
    const { asAlice, general } = await setup()
    for (let i = 0; i < 120; i++) {
      await asAlice.mutation(api.messages.send, { channelId: general, body: `m${i}` })
    }
    const seen: string[] = []
    let cursor: string | null = null
    let isDone = false
    while (!isDone) {
      const res = await asAlice.query(api.messages.list, {
        channelId: general,
        paginationOpts: { numItems: 50, cursor },
      })
      seen.push(...res.page.map((m) => m.body))
      cursor = res.continueCursor
      isDone = res.isDone
    }
    expect(seen).toHaveLength(120)
    expect(seen.at(-1)).toBe('m0')
  })

  test('参加したメンバーは読めて書け、外部の人は読めない', async () => {
    const { asAlice, asBob, workspaceId, general } = await setup()
    await asAlice.mutation(api.messages.send, { channelId: general, body: '内緒の話' })
    await expect(
      asBob.query(api.messages.list, { channelId: general, paginationOpts: firstPage }),
    ).rejects.toThrow('メンバーではありません')
    await expect(asBob.mutation(api.messages.send, { channelId: general, body: 'やあ' })).rejects.toThrow()

    const code = await asAlice.query(api.workspaces.inviteCode, { workspaceId })
    await asBob.mutation(api.workspaces.join, { code: code! })
    await asBob.mutation(api.messages.send, { channelId: general, body: 'やあ' })
    const page = await asAlice.query(api.messages.list, { channelId: general, paginationOpts: firstPage })
    expect(page.page.map((m) => `${m.authorName}:${m.body}`)).toEqual(['Bob:やあ', 'Alice:内緒の話'])
  })

  test('空と長すぎるメッセージは拒否する', async () => {
    const { asAlice, general } = await setup()
    await expect(asAlice.mutation(api.messages.send, { channelId: general, body: '   ' })).rejects.toThrow()
    await expect(
      asAlice.mutation(api.messages.send, { channelId: general, body: 'あ'.repeat(4001) }),
    ).rejects.toThrow('4000文字')
  })

  test('ログインしていないと何もできない', async () => {
    const { t, general } = await setup()
    await expect(t.query(api.messages.list, { channelId: general, paginationOpts: firstPage })).rejects.toThrow(
      'ログインが必要です',
    )
    expect(await t.query(api.workspaces.listMine, {})).toEqual([])
  })
})
