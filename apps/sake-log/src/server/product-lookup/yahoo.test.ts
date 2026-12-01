import assert from "node:assert/strict";
import { testCase } from "../../lib/test-case.ts";
import { createYahooShoppingLookup, parseYahooItemSearchResponse } from "./yahoo.ts";

testCase("Yahooの空応答とエラーは空の候補配列", () => {
  assert.deepEqual(parseYahooItemSearchResponse(null), []);
  assert.deepEqual(parseYahooItemSearchResponse({ hits: [] }), []);
  assert.deepEqual(parseYahooItemSearchResponse({ Error: { Message: "auth" } }), []);
  assert.deepEqual(
    parseYahooItemSearchResponse({ hits: [{ name: "x", url: "https://example/" }] }),
    [],
  );
});

testCase("Yahooは先頭1件ではなく候補配列とジャンル名を返す", () => {
  const hits = parseYahooItemSearchResponse({
    hits: [
      {
        name: " 獺祭 45 ",
        url: "https://store.shopping.yahoo.co.jp/example/item.html",
        image: {
          medium: "https://example.yahoo.co.jp/image/m.jpg",
          small: "https://example.yahoo.co.jp/image/s.jpg",
        },
        genreCategory: { name: "日本酒" },
        parentGenreCategories: [{ name: "飲料" }, { name: "食品" }],
      },
      {
        name: "獺祭 生酒",
        url: "https://store.shopping.yahoo.co.jp/example/nama.html",
        image: { small: "https://example.yahoo.co.jp/image/nama.jpg" },
      },
    ],
  });
  assert.equal(hits.length, 2);
  assert.equal(hits[0]?.name, "獺祭 45");
  assert.equal(hits[0]?.thumbnailUrl, "https://example.yahoo.co.jp/image/m.jpg");
  assert.deepEqual(hits[0]?.genreNames, ["日本酒", "飲料", "食品"]);
  assert.equal(hits[1]?.name, "獺祭 生酒");
  assert.deepEqual(hits[1]?.genreNames, []);
});

testCase("Yahooはresults=20で1リクエスト。在庫とソートは付けない", async () => {
  const originalFetch = globalThis.fetch;
  let seen = "";
  globalThis.fetch = async (input) => {
    seen = String(input);
    return new Response(JSON.stringify({ hits: [] }), { status: 200 });
  };
  try {
    const zero = await createYahooShoppingLookup("test-client").search("獺祭");
    assert.deepEqual(zero, []);
    const url = new URL(seen);
    assert.equal(url.searchParams.get("results"), "20");
    assert.equal(url.searchParams.get("start"), "1");
    assert.equal(url.searchParams.get("query"), "獺祭");
    assert.equal(url.searchParams.get("in_stock"), null);
    assert.equal(url.searchParams.get("sort"), null);
    globalThis.fetch = async () => new Response("error", { status: 500 });
    const fail = await createYahooShoppingLookup("test-client").search("獺祭");
    assert.deepEqual(fail, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
