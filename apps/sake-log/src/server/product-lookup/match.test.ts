import assert from "node:assert/strict";
import { isUntriedProductListing } from "../../lib/db-record.ts";
import { testCase } from "../../lib/test-case.ts";
import type { ProductListing } from "../../lib/types.ts";
import { extractSakeTypes } from "./normalize.ts";
import { buildSearchKeyword, pickProductListing, scoreProductCandidate } from "./match.ts";
import type { ProductCandidate, ProductMatchQuery } from "./types.ts";

function query(overrides: Partial<ProductMatchQuery> = {}): ProductMatchQuery {
  return {
    brandName: "",
    classification: "",
    variant: "",
    polishingRatio: "",
    volumeMl: "",
    ...overrides,
  };
}

function candidate(name: string, genreNames: string[] = []): ProductCandidate {
  return {
    name,
    pageUrl: "https://store.shopping.yahoo.co.jp/example/item.html",
    thumbnailUrl: "https://example.yahoo.co.jp/image/m.jpg",
    genreNames,
  };
}

testCase(
  "ラベル「獺祭 / 純米大吟醸 / 生酒」。商品名「獺祭 純米大吟醸 生酒 720ml」。40+25+30=95。",
  () => {
    const label = query({
      brandName: "獺祭",
      classification: "純米大吟醸",
      variant: "生酒",
    });
    const item = candidate("獺祭 純米大吟醸 生酒 720ml");
    assert.equal(scoreProductCandidate(label, item), 95);
    assert.equal(pickProductListing(label, [item])?.name, item.name);
  },
);

testCase(
  "ラベル歩合 45。商品名「獺祭 純米大吟醸 磨き四割五分 1800ml」。40+25+35=100。容量が違っても出す。720ml の同点が別にあればそちら。",
  () => {
    const label = query({
      brandName: "獺祭",
      classification: "純米大吟醸",
      polishingRatio: "45",
      volumeMl: "720",
    });
    const large = candidate("獺祭 純米大吟醸 磨き四割五分 1800ml");
    const small = candidate("獺祭 純米大吟醸 磨き四割五分 720ml");
    assert.equal(scoreProductCandidate(label, large), 100);
    assert.equal(scoreProductCandidate(label, small), 100);
    assert.equal(pickProductListing(label, [large])?.name, large.name);
    assert.equal(pickProductListing(label, [large, small])?.name, small.name);
  },
);

testCase(
  "ラベル「ひやおろし」。商品名「光栄菊 秋あがり」。同義語で +30。40+30=70。これは採点のテスト。Yahoo が秋あがりだけを返す保証ではない。",
  () => {
    const label = query({ brandName: "光栄菊", variant: "ひやおろし" });
    const item = candidate("光栄菊 秋あがり");
    assert.equal(scoreProductCandidate(label, item), 70);
    assert.equal(pickProductListing(label, [item])?.name, item.name);
  },
);

testCase(
  "ラベル「獺祭 / 純米大吟醸 / 生酒」、歩合なし。商品名「獺祭 純米大吟醸45 720ml」。種類欠落 -45、商品名だけ歩合 -20。40+25-45-20=0。",
  () => {
    const label = query({
      brandName: "獺祭",
      classification: "純米大吟醸",
      variant: "生酒",
    });
    const item = candidate("獺祭 純米大吟醸45 720ml");
    assert.equal(scoreProductCandidate(label, item), 0);
    assert.equal(pickProductListing(label, [item]), null);
  },
);

testCase(
  "ラベル「獺祭 / 純米大吟醸」、歩合 45、種類なし。商品名「獺祭 純米大吟醸45 生酒」。余分な種類 -50。40+25+35-50=50。",
  () => {
    const label = query({
      brandName: "獺祭",
      classification: "純米大吟醸",
      polishingRatio: "45",
    });
    const item = candidate("獺祭 純米大吟醸45 生酒");
    assert.equal(scoreProductCandidate(label, item), 50);
    assert.equal(pickProductListing(label, [item]), null);
  },
);

testCase(
  "ラベル「獺祭 / 純米大吟醸」、歩合 45。商品名「獺祭 純米大吟醸 磨き二割三分」。歩合不一致 -50。40+25-50=15。",
  () => {
    const label = query({
      brandName: "獺祭",
      classification: "純米大吟醸",
      polishingRatio: "45",
    });
    const item = candidate("獺祭 純米大吟醸 磨き二割三分");
    assert.equal(scoreProductCandidate(label, item), 15);
    assert.equal(pickProductListing(label, [item]), null);
  },
);

testCase("ラベル生酒。商品名「獺祭 生酒 飲み比べセット」。95-50=45。", () => {
  const label = query({
    brandName: "獺祭",
    classification: "純米大吟醸",
    variant: "生酒",
  });
  const item = candidate("獺祭 生酒 飲み比べセット");
  const score = scoreProductCandidate(label, item);
  // 商品名に純米大吟醸が無いので +25 は付かない。40+30-50=20。メモの 95-50=45 も閾値未満。
  assert.equal(score, 20);
  assert.ok(score !== null && score < 60);
  assert.equal(pickProductListing(label, [item]), null);
});

testCase("商品名「生酛 純米」。生酒の一致にも生酒の余分にも数えない。", () => {
  const productTypes = extractSakeTypes("生酛 純米");
  const labelTypes = extractSakeTypes("生酒");
  assert.equal(productTypes.has("生酒"), false);
  assert.equal(productTypes.has("生酛"), true);
  assert.equal(
    [...labelTypes].some((type) => type === "生酒" && productTypes.has(type)),
    false,
  );
  assert.equal(productTypes.has("生酒") && !labelTypes.has("生酒"), false);
  const label = query({ brandName: "純米", classification: "純米", variant: "生酒" });
  assert.equal(pickProductListing(label, [candidate("生酛 純米")]), null);
});

testCase("ラベルが銘柄だけ。商品名「獺祭 純米大吟醸45」。40-20=20。先頭でも出さない。", () => {
  const label = query({ brandName: "獺祭" });
  const item = candidate("獺祭 純米大吟醸45");
  assert.equal(scoreProductCandidate(label, item), 20);
  assert.equal(pickProductListing(label, [item, candidate("獺祭 純米大吟醸")]), null);
});

testCase(
  "候補がすべて 60 未満、または 0 件なら null。productListing: null は未試行の undefined と区別し、再検索しない。",
  () => {
    const label = query({ brandName: "獺祭" });
    assert.equal(pickProductListing(label, []), null);
    assert.equal(pickProductListing(label, [candidate("獺祭 純米大吟醸45")]), null);
    const tried: ProductListing | null | undefined = null;
    const untried: ProductListing | null | undefined = undefined;
    assert.equal(isUntriedProductListing(tried), false);
    assert.equal(isUntriedProductListing(untried), true);
  },
);

testCase("歩合だけの獺祭は銘柄と特定名称。生酒があるときは種類を1語足す", () => {
  assert.equal(
    buildSearchKeyword(
      query({
        brandName: "獺祭",
        classification: "純米大吟醸",
        polishingRatio: "45",
        volumeMl: "720",
      }),
    ),
    "獺祭 純米大吟醸",
  );
  assert.equal(
    buildSearchKeyword(
      query({
        brandName: "獺祭",
        classification: "純米大吟醸",
        variant: "生酒",
        polishingRatio: "45",
      }),
    ),
    "獺祭 生酒",
  );
  assert.equal(
    buildSearchKeyword(query({ brandName: "   ", classification: "純米", variant: "生酒" })),
    "",
  );
});

testCase("正しい酒のギフト箱は減点しない。ジャンルに酒が無ければ-30", () => {
  const label = query({ brandName: "獺祭", classification: "純米大吟醸", variant: "生酒" });
  const gift = candidate("獺祭 純米大吟醸 生酒 720ml ギフト箱");
  assert.equal(scoreProductCandidate(label, gift), 95);
  assert.equal(pickProductListing(label, [gift])?.name, gift.name);
  const book = candidate("獺祭 純米大吟醸 生酒", ["本"]);
  assert.equal(scoreProductCandidate(label, book), 65);
});

testCase("種類の字が無ければ容量でも歩合でもない最長トークンを1語足す。同義語は足さない", () => {
  assert.equal(
    buildSearchKeyword(
      query({ brandName: "獺祭", classification: "純米大吟醸", variant: "寒造早槽" }),
    ),
    "獺祭 寒造早槽",
  );
  assert.equal(
    buildSearchKeyword(query({ brandName: "光栄菊", variant: "Sunburst" })),
    "光栄菊 Sunburst",
  );
  assert.equal(
    buildSearchKeyword(query({ brandName: "光栄菊", variant: "秋あがり" })),
    "光栄菊 秋あがり",
  );
});

testCase(
  "(a) 最高点が同点の別商品が2件。容量でも区別できない。Yahoo の先頭（売れ筋）は採らず null。",
  () => {
    const label = query({ brandName: "獺祭", classification: "純米大吟醸", variant: "生酒" });
    const seller = candidate("獺祭 純米大吟醸 生酒 蔵元限定 720ml");
    const other = candidate("獺祭 純米大吟醸 生酒 寒造早槽 720ml");
    assert.equal(scoreProductCandidate(label, seller), 95);
    assert.equal(scoreProductCandidate(label, other), 95);
    assert.equal(pickProductListing(label, [seller, other]), null);
    assert.equal(pickProductListing({ ...label, volumeMl: "720" }, [seller, other]), null);
  },
);

testCase("(b) 明確に最高点の候補が1件なら、先頭でなくても表示する。", () => {
  const label = query({ brandName: "獺祭", classification: "純米大吟醸", variant: "生酒" });
  const runnerUp = candidate("獺祭 生酒 720ml");
  const top = candidate("獺祭 純米大吟醸 生酒 720ml");
  assert.equal(scoreProductCandidate(label, runnerUp), 70);
  assert.equal(scoreProductCandidate(label, top), 95);
  assert.equal(pickProductListing(label, [runnerUp, top])?.name, top.name);
});

testCase("(c) 全候補が 60 未満なら、同点が複数あっても null（従来どおり）。", () => {
  const label = query({ brandName: "獺祭" });
  const a = candidate("獺祭 純米大吟醸45");
  const b = candidate("獺祭 純米大吟醸50");
  assert.equal(scoreProductCandidate(label, a), 20);
  assert.equal(scoreProductCandidate(label, b), 20);
  assert.equal(pickProductListing(label, [a, b]), null);
});

testCase("同点の別商品のうち容量一致が1件だけなら、それを採用する。順序に依らない。", () => {
  const label = query({
    brandName: "獺祭",
    classification: "純米大吟醸",
    variant: "生酒",
    volumeMl: "720",
  });
  const large = candidate("獺祭 純米大吟醸 生酒 1800ml");
  const small = candidate("獺祭 純米大吟醸 生酒 720ml");
  assert.equal(pickProductListing(label, [large, small])?.name, small.name);
  assert.equal(pickProductListing(label, [small, large])?.name, small.name);
  // 容量一致が別商品で2件あれば絞れないので null。
  const otherSmall = candidate("獺祭 純米大吟醸 生酒 寒造早槽 720ml");
  assert.equal(pickProductListing(label, [large, small, otherSmall]), null);
});

testCase("同点でも正規化した商品名が同じなら同一商品の重複出品。先頭を表示する。", () => {
  const label = query({ brandName: "獺祭", classification: "純米大吟醸", variant: "生酒" });
  const first: ProductCandidate = {
    ...candidate("獺祭 純米大吟醸 生酒 720ml"),
    pageUrl: "https://store.shopping.yahoo.co.jp/shop-a/item.html",
  };
  // 全角スペース・全角英数字・大文字は NFKC と小文字化と空白除去で同じ名前になる。
  const duplicate: ProductCandidate = {
    ...candidate("獺祭　純米大吟醸生酒 ７２０ＭＬ"),
    pageUrl: "https://store.shopping.yahoo.co.jp/shop-b/item.html",
  };
  assert.equal(scoreProductCandidate(label, duplicate), 95);
  assert.equal(pickProductListing(label, [first, duplicate])?.pageUrl, first.pageUrl);
});
