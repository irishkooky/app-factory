import { describe, expect, it } from "vitest";
import {
  effectiveRuleDays,
  ruleOccurrenceDate,
  upsertRuleChange,
  validateRuleChanges,
} from "./ruleSchedule";

const smbc = { dayOfMonth: 10, changes: [{ fromMonth: "2027-02", dayOfMonth: 26 }] };

describe("effectiveRuleDays / ruleOccurrenceDate", () => {
  it("変更が無ければルール本体の値", () => {
    expect(effectiveRuleDays({ dayOfMonth: 10, closingDay: 15 }, "2027-05")).toEqual({
      dayOfMonth: 10,
      closingDay: 15,
    });
  });

  it("変更月の前月は元の日、変更月以降は新しい日", () => {
    expect(ruleOccurrenceDate(smbc, "2027-01")).toBe("2027-01-10");
    expect(ruleOccurrenceDate(smbc, "2027-02")).toBe("2027-02-26");
    expect(ruleOccurrenceDate(smbc, "2027-08")).toBe("2027-08-26");
  });

  it("複数の変更では fromMonth <= month の最新を使う", () => {
    const rule = {
      dayOfMonth: 10,
      changes: [
        { fromMonth: "2027-02", dayOfMonth: 26 },
        { fromMonth: "2027-06", dayOfMonth: 5 },
      ],
    };
    expect(ruleOccurrenceDate(rule, "2027-05")).toBe("2027-05-26");
    expect(ruleOccurrenceDate(rule, "2027-06")).toBe("2027-06-05");
  });

  it("変更後の日も月末にクランプされる（31日 → 2月28日・うるう年29日）", () => {
    const rule = { dayOfMonth: 10, changes: [{ fromMonth: "2027-01", dayOfMonth: 31 }] };
    expect(ruleOccurrenceDate(rule, "2027-02")).toBe("2027-02-28");
    expect(ruleOccurrenceDate(rule, "2028-02")).toBe("2028-02-29");
    expect(ruleOccurrenceDate(rule, "2027-04")).toBe("2027-04-30");
  });

  it("締め日は変更側に無ければルール本体の値、あれば変更側", () => {
    const rule = {
      dayOfMonth: 10,
      closingDay: 15,
      changes: [
        { fromMonth: "2027-02", dayOfMonth: 26 },
        { fromMonth: "2027-04", dayOfMonth: 26, closingDay: 5 },
      ],
    };
    expect(effectiveRuleDays(rule, "2027-03")).toEqual({ dayOfMonth: 26, closingDay: 15 });
    expect(effectiveRuleDays(rule, "2027-04")).toEqual({ dayOfMonth: 26, closingDay: 5 });
  });
});

describe("validateRuleChanges", () => {
  it("正しい入力と空配列は通る", () => {
    expect(validateRuleChanges([])).toBeUndefined();
    expect(
      validateRuleChanges([
        { fromMonth: "2027-02", dayOfMonth: 26 },
        { fromMonth: "2027-06", dayOfMonth: 31, closingDay: 1 },
      ]),
    ).toBeUndefined();
  });

  it.each([
    ["2027-2", "形式"],
    ["2027-13", "形式"],
    ["2027-00", "形式"],
    ["2027-02-01", "形式"],
  ])("fromMonth=%s は拒否", (fromMonth, word) => {
    expect(validateRuleChanges([{ fromMonth, dayOfMonth: 1 }])).toContain(word);
  });

  it.each([0, 32, 1.5, Number.NaN])("dayOfMonth=%s は拒否", (dayOfMonth) => {
    expect(validateRuleChanges([{ fromMonth: "2027-02", dayOfMonth }])).toContain("変更後の日");
  });

  it.each([0, 32, 2.5])("closingDay=%s は拒否", (closingDay) => {
    expect(validateRuleChanges([{ fromMonth: "2027-02", dayOfMonth: 1, closingDay }])).toContain(
      "締め日",
    );
  });

  it("昇順でなければ拒否", () => {
    expect(
      validateRuleChanges([
        { fromMonth: "2027-06", dayOfMonth: 1 },
        { fromMonth: "2027-02", dayOfMonth: 2 },
      ]),
    ).toContain("古い順");
  });

  it("fromMonth の重複は拒否", () => {
    expect(
      validateRuleChanges([
        { fromMonth: "2027-02", dayOfMonth: 1 },
        { fromMonth: "2027-02", dayOfMonth: 2 },
      ]),
    ).toContain("重複");
  });
});

describe("upsertRuleChange", () => {
  it("昇順に差し込み、同じ月は置き換える（結果は検証を通る）", () => {
    let changes = upsertRuleChange([], { fromMonth: "2027-06", dayOfMonth: 5 });
    changes = upsertRuleChange(changes, { fromMonth: "2027-02", dayOfMonth: 26 });
    changes = upsertRuleChange(changes, { fromMonth: "2027-06", dayOfMonth: 7 });
    expect(changes).toEqual([
      { fromMonth: "2027-02", dayOfMonth: 26 },
      { fromMonth: "2027-06", dayOfMonth: 7 },
    ]);
    expect(validateRuleChanges(changes)).toBeUndefined();
  });
});
