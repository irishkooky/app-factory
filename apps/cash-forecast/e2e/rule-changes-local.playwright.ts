import { clerk } from '@clerk/testing/playwright'
import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * 捨てるローカル Convex だけで、定期の引き落とし日を指定月以降だけ変える画面を通す。
 * 共有の本番デプロイ（hip-gopher-345 / *.convex.cloud）へは繋がない。
 * 既定の e2e/playwright.config.ts は *.spec.ts だけを拾うので、このファイルはそこには入らない。
 */
const storeDir = '/cursor/stores/bc-c803f8f1-bb61-46e3-8c93-8305f25c800c/media/cash-forecast-rule-changes'
const email = process.env.E2E_CLERK_USER_EMAIL ?? 'cash-forecast-e2e+clerk_test@example.com'
const envFile = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../.env.local')

function assertLocalOnly() {
  const env = readFileSync(envFile, 'utf8')
  const url = env.match(/^VITE_CONVEX_URL=(.*)$/m)?.[1]?.trim() ?? ''
  if (url !== 'http://127.0.0.1:3210') {
    throw new Error(`ローカル Convex 以外には書かない。VITE_CONVEX_URL=${url || '(なし)'}`)
  }
  if (/hip-gopher|convex\.cloud/.test(env)) {
    throw new Error('.env.local にクラウドの Convex があるため中止した')
  }
}

function smbcRows(texts: string[]): string[] {
  return texts.map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.includes('三井住友'))
}

function hasDate(rows: string[], date: string): boolean {
  return rows.some((row) => row.split(' ').includes(date))
}

test('三井住友を2027-02から26日にし、削除すると10日に戻る', async ({ page, baseURL }) => {
  assertLocalOnly()
  if (!baseURL?.startsWith('http://localhost') && !baseURL?.startsWith('http://127.0.0.1')) {
    throw new Error(`ローカルの画面以外では動かさない: ${baseURL}`)
  }
  page.on('request', (req) => {
    const url = req.url()
    if (url.includes('hip-gopher') || url.includes('.convex.cloud')) {
      throw new Error(`クラウドの Convex へ通信した: ${url}`)
    }
  })

  mkdirSync(storeDir, { recursive: true })

  await page.goto('/')
  await clerk.loaded({ page })
  await clerk.signIn({ page, emailAddress: email })
  await page.goto('/')
  await clerk.loaded({ page })

  const start = page.getByRole('button', { name: 'はじめる' })
  const menu = page.getByRole('button', { name: 'メニュー' })
  await expect(start.or(menu)).toBeVisible({ timeout: 60_000 })
  if (await start.isVisible()) {
    await start.click()
    await expect(menu).toBeVisible({ timeout: 30_000 })
  }

  await menu.click()
  await page.getByRole('button', { name: 'ルール管理' }).click()
  const rulesDialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'ルール管理' }) })
  await expect(rulesDialog.getByRole('heading', { name: 'ルール管理' })).toBeVisible()

  const other = rulesDialog.getByRole('button', { name: /その他の毎月の予定を入力する/ })
  const addRule = rulesDialog.getByRole('button', { name: '＋ルールを追加' })
  if (await other.count()) await other.click()
  else await addRule.click()

  await rulesDialog.getByRole('textbox', { name: '名前' }).fill('三井住友')
  await rulesDialog.getByRole('textbox', { name: '金額' }).fill('50000')
  await rulesDialog.getByRole('textbox', { name: '毎月◯日' }).fill('10')
  await rulesDialog.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('毎月10日')).toBeVisible({ timeout: 20_000 })

  await rulesDialog.getByRole('button', { name: '編集' }).click()
  await expect(rulesDialog.getByText('◯月から変更（任意）')).toBeVisible()
  await rulesDialog.locator('input[type="month"]').fill('2027-02')
  await rulesDialog.getByRole('textbox', { name: '日', exact: true }).fill('26')
  await rulesDialog.getByRole('button', { name: '追加' }).click()
  await expect(rulesDialog.getByText('2027年2月から毎月26日')).toBeVisible()
  await rulesDialog.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('2027年2月から毎月26日')).toBeVisible({ timeout: 20_000 })

  await rulesDialog.screenshot({ path: path.join(storeDir, 'rule-card.png') })

  await rulesDialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'ルール管理' })).toBeHidden({ timeout: 10_000 })

  const changedRows = smbcRows(await page.getByRole('button').allInnerTexts())
  console.log('changed', changedRows)
  expect(hasDate(changedRows, '1/10')).toBe(true)
  expect(hasDate(changedRows, '2/26')).toBe(true)
  expect(hasDate(changedRows, '3/26')).toBe(true)
  expect(hasDate(changedRows, '2/10')).toBe(false)
  await page.screenshot({ path: path.join(storeDir, 'forecast-before-change.png'), fullPage: true })

  await menu.click()
  await page.getByRole('button', { name: 'ルール管理' }).click()
  await rulesDialog.getByRole('button', { name: '編集' }).click()
  await rulesDialog.getByRole('button', { name: '削除' }).click()
  await expect(rulesDialog.getByText('2027年2月から毎月26日')).toBeHidden()
  await rulesDialog.getByRole('button', { name: '保存' }).click()
  await expect(rulesDialog.getByText('毎月10日')).toBeVisible({ timeout: 20_000 })
  await expect(rulesDialog.getByText('2027年2月から毎月26日')).toHaveCount(0)

  await rulesDialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'ルール管理' })).toBeHidden({ timeout: 10_000 })

  const restoredRows = smbcRows(await page.getByRole('button').allInnerTexts())
  console.log('restored', restoredRows)
  expect(hasDate(restoredRows, '1/10')).toBe(true)
  expect(hasDate(restoredRows, '2/10')).toBe(true)
  expect(hasDate(restoredRows, '2/26')).toBe(false)
  expect(hasDate(restoredRows, '3/10')).toBe(true)
  await page.screenshot({ path: path.join(storeDir, 'forecast-after-delete.png'), fullPage: true })
})
