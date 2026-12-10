import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const ruleChangeValidator = v.object({
  fromMonth: v.string(), // "YYYY-MM"。この月の発生から適用
  dayOfMonth: v.number(), // 1..31
  closingDay: v.optional(v.number()), // 1..31。省略時はルール本体の closingDay
});

export default defineSchema({
  settings: defineTable({
    userId: v.string(),
    anchorDate: v.string(), // "YYYY-MM-DD"（この日の終了時点の残高、という意味論）
    anchorBalance: v.number(), // 整数円
    threshold: v.number(), // 警告しきい値。初期値 100000
  }).index("by_user", ["userId"]),

  rules: defineTable({
    userId: v.string(),
    name: v.string(),
    kind: v.union(v.literal("income"), v.literal("expense")),
    amount: v.number(), // 整数円 >= 0
    dayOfMonth: v.number(), // 1..31。月の日数を超える場合は末日にクランプ
    endDate: v.optional(v.string()), // "YYYY-MM-DD"。この日より後の発生は生成しない
    closingDay: v.optional(v.number()), // 1..31。クレカの締め日。設定時は利用期間を表示に付与。月の日数を超える場合は末日にクランプ
    // 「◯月から日付を変更」。fromMonth 昇順・重複なし。月ごとの実効値は src/lib/ruleSchedule.ts の effectiveRuleDays
    changes: v.optional(v.array(ruleChangeValidator)),
  }).index("by_user", ["userId"]),

  transactions: defineTable({
    userId: v.string(),
    date: v.string(), // "YYYY-MM-DD"
    name: v.string(),
    kind: v.union(v.literal("income"), v.literal("expense")),
    amount: v.number(), // 整数円 >= 0。合算行がある場合はその合計
    // 任意の金額内訳。[] または欠落 = 内訳なし（amount のみ）。各行の label は任意メモ。
    amountBreakdown: v.optional(
      v.array(
        v.object({
          amount: v.number(),
          label: v.optional(v.string()),
        }),
      ),
    ),
    ruleId: v.optional(v.id("rules")), // ルール確定（上書き）の場合のみ
    ruleMonth: v.optional(v.string()), // "YYYY-MM"。どの月の仮想行を置き換えるか
    addon: v.optional(v.boolean()), // true = ルール月への上乗せ。ruleId/ruleMonth とセットで使う
    actual: v.optional(v.boolean()), // true = 実績（基準日以前に実際に起きた入出金）
    batchId: v.optional(v.string()), // 実績化した照合（reconcile）操作のバッチID。Undo用
    importBatchId: v.optional(v.string()), // PDF取り込み1回分のID。取り消し用（reconcileのbatchIdとは別物）
    importKey: v.optional(v.string()), // 取り込み行の同一性キー "jfc:<取引番号>:<回数>"。再取り込み時の重複防止
    /** reparentBreakdownLineToRuleAddon 由来の上乗せのみ: 元の親取引へ戻す用（既存行は未設定） */
    reparentOriginSourceId: v.optional(v.id("transactions")),
    reparentOriginSourceIndex: v.optional(v.number()),
  })
    .index("by_user_date", ["userId", "date"])
    .index("by_user_rule", ["userId", "ruleId", "ruleMonth"])
    .index("by_user_import_key", ["userId", "importKey"])
    .index("by_user_import_batch", ["userId", "importBatchId"]),

  // アプリ非依存（billing.ts参照）。Stripeサブスクの現在状態のミラー。
  subscriptions: defineTable({
    userId: v.string(),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    status: v.string(), // Stripeのsubscription status（active/trialing/past_due/canceled/...）
    currentPeriodEnd: v.number(), // エポックミリ秒
  })
    .index("by_user", ["userId"])
    .index("by_customer", ["stripeCustomerId"]),

  // 予測の答え合わせ: 四半期末ごとに1件。その日の残高と、1〜4四半期先の四半期末の予測残高。
  forecastSnapshots: defineTable({
    userId: v.string(),
    takenOn: v.string(), // 四半期末 "YYYY-MM-DD"（JST）
    balance: v.number(), // takenOn 時点の残高（メイン画面の「今日時点の残高」と同じ計算）
    predictions: v.array(
      v.object({
        date: v.string(), // 予測先の四半期末
        balance: v.number(),
      }),
    ),
  }).index("by_user_taken", ["userId", "takenOn"]),
});
