// ルールの「◯月から日付を変更」を扱う純粋関数。
// 月ごとの実効の引落日・締め日はここでだけ決める（forecast / convex の両方から使う）。

import { clampedDateInMonth } from "./date";

export type RuleDayChange = {
  fromMonth: string; // "YYYY-MM"。この月の発生から適用
  dayOfMonth: number; // 1..31
  closingDay?: number; // 1..31。省略時はルール本体の締め日
};

export type RuleDays = {
  dayOfMonth: number;
  closingDay?: number;
  changes?: RuleDayChange[];
};

/** month（"YYYY-MM"）の発生に使う引落日・締め日。fromMonth <= month の最新の変更、無ければルール本体の値。 */
export function effectiveRuleDays(
  rule: RuleDays,
  month: string,
): { dayOfMonth: number; closingDay?: number } {
  let latest: RuleDayChange | undefined;
  for (const change of rule.changes ?? []) {
    if (
      change.fromMonth <= month &&
      (latest === undefined || change.fromMonth > latest.fromMonth)
    ) {
      latest = change;
    }
  }
  if (latest === undefined) return { dayOfMonth: rule.dayOfMonth, closingDay: rule.closingDay };
  return { dayOfMonth: latest.dayOfMonth, closingDay: latest.closingDay ?? rule.closingDay };
}

/** month の発生日（月末を超える日は末日にクランプ）。 */
export function ruleOccurrenceDate(rule: RuleDays, month: string): string {
  return clampedDateInMonth(month, effectiveRuleDays(rule, month).dayOfMonth);
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function isDay(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 31;
}

/** changes の検証。問題があれば日本語のエラーメッセージ、無ければ undefined。 */
export function validateRuleChanges(changes: RuleDayChange[]): string | undefined {
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i]!;
    if (!MONTH_RE.test(change.fromMonth)) return "変更開始月の形式が正しくありません";
    if (!isDay(change.dayOfMonth)) return "変更後の日は1から31の整数で入力してください";
    if (change.closingDay !== undefined && !isDay(change.closingDay)) {
      return "変更後の締め日は1から31の整数で入力してください";
    }
    if (i > 0) {
      const prev = changes[i - 1]!.fromMonth;
      if (prev === change.fromMonth) return "同じ月の変更が重複しています";
      if (prev > change.fromMonth) return "変更は開始月の古い順に並べてください";
    }
  }
  return undefined;
}

/** 編集フォーム用: 同じ fromMonth があれば置き換え、fromMonth 昇順で返す（validateRuleChanges を満たす形）。 */
export function upsertRuleChange(changes: RuleDayChange[], change: RuleDayChange): RuleDayChange[] {
  return [...changes.filter((c) => c.fromMonth !== change.fromMonth), change].sort((a, b) =>
    a.fromMonth < b.fromMonth ? -1 : a.fromMonth > b.fromMonth ? 1 : 0,
  );
}
