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

async function withBob() {
  const s = await setup()
  const code = await s.asAlice.query(api.workspaces.inviteCode, { workspaceId: s.workspaceId })
  await s.asBob.mutation(api.workspaces.join, { code: code! })
  return s
}

describe('threads', () => {
  test('返信はチャンネルの一覧に出ず、親に件数が付く', async () => {
    const { asAlice, asBob, general } = await withBob()
    const parent = await asAlice.mutation(api.messages.send, { channelId: general, body: '親' })
    await asBob.mutation(api.messages.send, { channelId: general, body: '返信1', parentId: parent })
    await asAlice.mutation(api.messages.send, { channelId: general, body: '返信2', parentId: parent })

    const page = await asAlice.query(api.messages.list, { channelId: general, paginationOpts: firstPage })
    expect(page.page.map((m) => m.body)).toEqual(['親'])
    expect(page.page[0]).toMatchObject({ replyCount: 2, replyUserIds: ['user_alice', 'user_bob'] })

    const thread = await asBob.query(api.messages.thread, { parentId: parent })
    expect(thread?.replies.map((m) => m.body)).toEqual(['返信1', '返信2'])
    await expect(
      asBob.mutation(api.messages.send, { channelId: general, body: 'x', parentId: thread!.replies[0]._id }),
    ).rejects.toThrow('返信には返信できません')
  })

  test('返信付きの親を消すと抜け殻が残り、最後の返信が消えると親も消える', async () => {
    const { asAlice, asBob, general } = await withBob()
    const parent = await asAlice.mutation(api.messages.send, { channelId: general, body: '親' })
    const reply = await asBob.mutation(api.messages.send, { channelId: general, body: '返信', parentId: parent })
    await expect(asBob.mutation(api.messages.remove, { messageId: parent })).rejects.toThrow('自分のメッセージ')
    await asAlice.mutation(api.messages.remove, { messageId: parent })
    let page = await asAlice.query(api.messages.list, { channelId: general, paginationOpts: firstPage })
    expect(page.page[0]).toMatchObject({ deleted: true, body: '' })
    await asBob.mutation(api.messages.remove, { messageId: reply })
    page = await asAlice.query(api.messages.list, { channelId: general, paginationOpts: firstPage })
    expect(page.page).toHaveLength(0)
  })
})

describe('reactions, edit, pin', () => {
  test('同じ絵文字を押すと付け外しされる', async () => {
    const { asAlice, asBob, general } = await withBob()
    const id = await asAlice.mutation(api.messages.send, { channelId: general, body: 'やった' })
    await asAlice.mutation(api.messages.toggleReaction, { messageId: id, emoji: '🎉' })
    await asBob.mutation(api.messages.toggleReaction, { messageId: id, emoji: '🎉' })
    await asBob.mutation(api.messages.toggleReaction, { messageId: id, emoji: '👍' })
    let m = (await asAlice.query(api.messages.list, { channelId: general, paginationOpts: firstPage })).page[0]
    expect(m.reactions).toEqual([
      { emoji: '🎉', userIds: ['user_alice', 'user_bob'] },
      { emoji: '👍', userIds: ['user_bob'] },
    ])
    await asBob.mutation(api.messages.toggleReaction, { messageId: id, emoji: '👍' })
    m = (await asAlice.query(api.messages.list, { channelId: general, paginationOpts: firstPage })).page[0]
    expect(m.reactions).toEqual([{ emoji: '🎉', userIds: ['user_alice', 'user_bob'] }])
  })

  test('編集は本人だけで、編集済みになる。ピンは一覧に出る', async () => {
    const { asAlice, asBob, general } = await withBob()
    const id = await asAlice.mutation(api.messages.send, { channelId: general, body: 'たいぽ' })
    await expect(asBob.mutation(api.messages.edit, { messageId: id, body: '乗っ取り' })).rejects.toThrow()
    await asAlice.mutation(api.messages.edit, { messageId: id, body: 'タイポ' })
    await asBob.mutation(api.messages.togglePin, { messageId: id })
    const pinned = await asAlice.query(api.messages.pinned, { channelId: general })
    expect(pinned.map((m) => m.body)).toEqual(['タイポ'])
    expect(pinned[0].editedAt).toBeTypeOf('number')
  })
})

describe('unread and mentions', () => {
  test('他人の投稿が未読になり、既読にすると消える。メンションも数える', async () => {
    const { asAlice, asBob, workspaceId, general } = await withBob()
    await asAlice.mutation(api.messages.send, { channelId: general, body: 'おはよう' })
    await asAlice.mutation(api.messages.send, { channelId: general, body: '@Bob 見て' })
    await asAlice.mutation(api.messages.send, { channelId: general, body: '自分のは数えない？' })

    const bobRow = async () =>
      (await asBob.query(api.channels.sidebar, { workspaceId })).find((r) => r._id === general)!
    expect(await bobRow()).toMatchObject({ unread: 3, mentions: 1 })
    const aliceRow = (await asAlice.query(api.channels.sidebar, { workspaceId })).find((r) => r._id === general)!
    expect(aliceRow).toMatchObject({ unread: 0, mentions: 0 })

    await asBob.mutation(api.channels.markRead, { channelId: general })
    expect(await bobRow()).toMatchObject({ unread: 0, mentions: 0 })
  })
})

describe('direct messages', () => {
  test('DM は当事者だけが見られ、同じ相手なら同じ DM を返す', async () => {
    const { t, asAlice, asBob, workspaceId } = await withBob()
    const dm = await asAlice.mutation(api.channels.openDm, { workspaceId, userId: 'user_bob' })
    expect(await asBob.mutation(api.channels.openDm, { workspaceId, userId: 'user_alice' })).toEqual(dm)
    await asAlice.mutation(api.messages.send, { channelId: dm, body: 'ないしょ' })

    const carol = t.withIdentity({ subject: 'user_carol', name: 'Carol' })
    const code = await asAlice.query(api.workspaces.inviteCode, { workspaceId })
    await carol.mutation(api.workspaces.join, { code: code! })
    await expect(carol.query(api.messages.list, { channelId: dm, paginationOpts: firstPage })).rejects.toThrow(
      'DMの参加者ではありません',
    )
    expect((await carol.query(api.channels.sidebar, { workspaceId })).some((r) => r._id === dm)).toBe(false)
    expect((await asBob.query(api.channels.list, { workspaceId })).some((c) => c._id === dm)).toBe(false)
    expect(await carol.query(api.messages.search, { workspaceId, text: 'ないしょ' })).toEqual([])
    expect((await asBob.query(api.messages.search, { workspaceId, text: 'ないしょ' })).map((m) => m.body)).toEqual([
      'ないしょ',
    ])
  })
})

describe('leave', () => {
  test('退出すると一覧から消え、最後の1人が抜けるとワークスペースも消える', async () => {
    const { t, asAlice, asBob, workspaceId } = await withBob()
    await asBob.mutation(api.workspaces.leave, { workspaceId })
    expect(await asBob.query(api.workspaces.listMine, {})).toEqual([])
    await asAlice.mutation(api.workspaces.leave, { workspaceId })
    await t.finishAllScheduledFunctions(() => {})
    const left = await t.run(async (ctx) => ({
      workspace: await ctx.db.get(workspaceId),
      channels: (await ctx.db.query('channels').collect()).length,
    }))
    expect(left).toEqual({ workspace: null, channels: 0 })
  })
})
