import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { AmountBreakdownEntry } from "./amountLines";
import { addMonths, monthOf, usagePeriodLabel } from "./date";
import { effectiveRuleDays, ruleOccurrenceDate } from "./ruleSchedule";
import { signedAmount, type Kind } from "./money";

export type AddonReparentOrigin = {
  sourceId: Id<"transactions">;
  sourceIndex: number;
};

export type AddonInfo = {
  txId: Id<"transactions">;
  name: string; // 表示用（未入力なら "上乗せ"）
  rawName: string; // 保存されている生の名前（編集フォームの初期値用。未入力なら ""）
  kind: Kind;
  amount: number;
  /** 内訳行から移動してできた上乗せのみ */
  reparentOrigin?: AddonReparentOrigin;
};

/** 上乗せの表示名。名前が未入力（空文字）のときは既定ラベルを返す。 */
export function addonDisplayName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : "上乗せ";
}

export type ForecastRow = {
  key: string; // "tx-<_id>" または "rule-<ruleId>-<yyyy-mm>"
  date: string;
  name: string;
  rawName?: string; // 表示用 name がフォールバックされている場合の生の名前。編集フォームの初期値用
  periodLabel?: string; // クレカ等の締め日が設定されたルール由来の行に付く利用期間表示「（8/19-9/18）」。name には混ぜない
  kind: Kind;
  amount: number;
  /** Edit-form memory for optional line labels. List UI ignores this. */
  amountBreakdown?: AmountBreakdownEntry[];
  balance: number; // この行適用後の残高
  isVirtual: boolean; // true = ルール由来の仮想行（未確定の予定）
  txId?: Id<"transactions">;
  ruleId?: Id<"rules">;
  ruleMonth?: string; // 仮想行に設定（確定時に使う）
  belowThreshold: boolean;
  baseAmount?: number; // 仮想行のみ: ルールのベース額
  addons?: AddonInfo[]; // 仮想行: 合算中のアドオン / 上書き行: 吸収されたアドオン
};

type UnpricedRow = Omit<ForecastRow, "balance" | "belowThreshold">;

type EntrySortKey = { date: string; kind: Kind; name: string };

export function compareEntries(a: EntrySortKey, b: EntrySortKey): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.kind !== b.kind) return a.kind === "income" ? -1 : 1;
  return a.name.localeCompare(b.name, "ja");
}

type Tx = Doc<"transactions">;

function occurrenceKey(ruleId: Id<"rules">, ruleMonth: string): string {
  return `${ruleId}:${ruleMonth}`;
}

function occurrenceKeyOf(tx: Tx): string | undefined {
  return tx.ruleId !== undefined && tx.ruleMonth !== undefined ? occurrenceKey(tx.ruleId, tx.ruleMonth) : undefined;
}

function occurrenceKeys(txs: Tx[]): Set<string> {
  return new Set(txs.map(occurrenceKeyOf).filter((key) => key !== undefined));
}

function txRow(tx: Tx) {
  return {
    key: `tx-${tx._id}`,
    date: tx.date,
    kind: tx.kind,
    amount: tx.amount,
    amountBreakdown: tx.amountBreakdown,
    isVirtual: false,
    txId: tx._id,
    ruleId: tx.ruleId,
    ruleMonth: tx.ruleMonth,
  };
}

function addonInfos(txs: Tx[]): AddonInfo[] | undefined {
  if (txs.length === 0) return undefined;
  return txs.map((tx) => ({
    txId: tx._id,
    name: addonDisplayName(tx.name),
    rawName: tx.name,
    kind: tx.kind,
    amount: tx.amount,
    ...(tx.reparentOriginSourceId !== undefined && tx.reparentOriginSourceIndex !== undefined
      ? {
          reparentOrigin: {
            sourceId: tx.reparentOriginSourceId,
            sourceIndex: tx.reparentOriginSourceIndex,
          },
        }
      : {}),
  }));
}

export function buildForecast(input: {
  anchorDate: string;
  anchorBalance: number;
  threshold: number;
  rules: Doc<"rules">[];
  transactions: Tx[]; // date > anchorDate のもの（クエリで絞り済み）
  /**
   * date <= anchorDate の取引（listHistory の結果）。行としては表示しないが、
   * 「その (ruleId, ruleMonth) は既に確定・実績化済み」の判定にだけ使う。
   * これを渡さないと、実績化された月の仮想行（予定）が復活してしまう。
   */
  historyTransactions?: Tx[];
  horizonEnd: string;
}): ForecastRow[] {
  const { anchorDate, anchorBalance, threshold, rules, transactions, historyTransactions, horizonEnd } = input;

  const inHorizon = (date: string) => anchorDate < date && date <= horizonEnd;
  const ruleById = new Map(rules.map((rule) => [rule._id, rule] as const));

  const manualOrOverrideTxs = transactions.filter((tx) => tx.addon !== true);

  // 予測期間外の上書き行は、その月の仮想行を抑止しない（上乗せが合算先を失うのを防ぐ）。
  const inHorizonOverrideKeys = occurrenceKeys(manualOrOverrideTxs.filter((tx) => inHorizon(tx.date)));
  // 履歴側（date <= anchorDate）で既に確定・実績化済みのキー。
  // 仮想行の抑止には使うが、「吸収してくれる表示行がある」ことは意味しないので
  // overriddenKeys とは別集合にする（孤児アドオン判定に混ぜると、合算先も吸収先も無い
  // アドオンの金額が黙って消えてしまう）。
  const settledInHistoryKeys = occurrenceKeys((historyTransactions ?? []).filter((tx) => tx.addon !== true));

  const addonsByKey = new Map<string, { ruleId: Id<"rules">; txs: Tx[] }>();
  const addonTxs = transactions.filter((tx) => tx.addon === true).sort((a, b) => a._creationTime - b._creationTime);
  for (const tx of addonTxs) {
    if (tx.ruleId === undefined || tx.ruleMonth === undefined) continue;
    const key = occurrenceKey(tx.ruleId, tx.ruleMonth);
    const group = addonsByKey.get(key);
    if (group) {
      group.txs.push(tx);
    } else {
      addonsByKey.set(key, { ruleId: tx.ruleId, txs: [tx] });
    }
  }

  const txRows: UnpricedRow[] = manualOrOverrideTxs
    .filter((tx) => inHorizon(tx.date))
    .map((tx) => {
      const key = occurrenceKeyOf(tx);
      const rule = tx.ruleId !== undefined ? ruleById.get(tx.ruleId) : undefined;
      // 確定行の締め日は、その行が置き換えた発生の月（ruleMonth）の実効値を使う
      const closingDay =
        rule !== undefined ? effectiveRuleDays(rule, tx.ruleMonth ?? monthOf(tx.date)).closingDay : undefined;
      return {
        ...txRow(tx),
        name: tx.name,
        periodLabel: closingDay !== undefined ? usagePeriodLabel(tx.date, closingDay) : undefined,
        addons: addonInfos(key === undefined ? [] : (addonsByKey.get(key)?.txs ?? [])),
      };
    });

  const virtualRows: UnpricedRow[] = [];
  const endMonth = monthOf(horizonEnd);
  for (const rule of rules) {
    let month = monthOf(anchorDate);
    // 安全のため月数の上限を設ける（無限ループ防止）
    for (let i = 0; i < 1200 && month <= endMonth; i++, month = addMonths(month, 1)) {
      const { closingDay } = effectiveRuleDays(rule, month);
      const date = ruleOccurrenceDate(rule, month);
      if (!inHorizon(date)) continue;
      if (rule.endDate !== undefined && date > rule.endDate) continue;
      const key = occurrenceKey(rule._id, month);
      if (inHorizonOverrideKeys.has(key) || settledInHistoryKeys.has(key)) continue;

      const addonTxsForMonth = addonsByKey.get(key)?.txs ?? [];
      const signedTotal = addonTxsForMonth.reduce(
        (sum, tx) => sum + signedAmount(tx.kind, tx.amount),
        signedAmount(rule.kind, rule.amount),
      );
      virtualRows.push({
        key: `rule-${rule._id}-${month}`,
        date,
        name: rule.name,
        periodLabel: closingDay !== undefined ? usagePeriodLabel(date, closingDay) : undefined,
        kind: signedTotal === 0 ? rule.kind : signedTotal > 0 ? "income" : "expense",
        amount: Math.abs(signedTotal),
        isVirtual: true,
        ruleId: rule._id,
        ruleMonth: month,
        baseAmount: rule.amount,
        addons: addonInfos(addonTxsForMonth),
      });
    }
  }

  const joinableKeys = new Set<string>();
  for (const row of txRows) {
    if (row.ruleId !== undefined && row.ruleMonth !== undefined) {
      joinableKeys.add(occurrenceKey(row.ruleId, row.ruleMonth));
    }
  }
  for (const row of virtualRows) {
    if (row.ruleId !== undefined && row.ruleMonth !== undefined) {
      joinableKeys.add(occurrenceKey(row.ruleId, row.ruleMonth));
    }
  }

  const orphanAddonRows: UnpricedRow[] = [];
  for (const [, group] of addonsByKey) {
    for (const tx of group.txs) {
      const key = occurrenceKeyOf(tx);
      if (key === undefined || joinableKeys.has(key)) continue;
      if (!inHorizon(tx.date)) continue;
      orphanAddonRows.push({ ...txRow(tx), name: addonDisplayName(tx.name), rawName: tx.name });
    }
  }

  const allRows = [...txRows, ...orphanAddonRows, ...virtualRows].sort(compareEntries);

  let balance = anchorBalance;
  return allRows.map((row) => {
    balance += signedAmount(row.kind, row.amount);
    return {
      ...row,
      balance,
      belowThreshold: balance < threshold,
    };
  });
}
