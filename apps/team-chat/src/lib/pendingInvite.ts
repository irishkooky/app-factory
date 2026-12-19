/**
 * 招待コードをログインの前後で持ち越す。
 * Google ログインはページを離れて戻ってくるので、URL の ?join= が落ちることがある。
 * 落ちると「ワークスペースを作る」画面が出て、招待先とは別のワークスペースができてしまう
 */
const KEY = 'team-chat:pending-invite'

export function savePendingInvite(code: string) {
  try {
    localStorage.setItem(KEY, code)
  } catch {
    // ストレージが使えない環境では URL だけに頼る
  }
}

export function loadPendingInvite(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined
  } catch {
    return undefined
  }
}

export function clearPendingInvite() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // 何もしない
  }
}
