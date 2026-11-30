import assert from "node:assert/strict";
import { buildProductKeyword, createRakutenLookup, parseRakutenSearchResponse } from "./rakuten.ts";
import { registerSuite } from "../../lib/test-case.ts";

assert.equal(parseRakutenSearchResponse(null), null);
assert.equal(parseRakutenSearchResponse({ Items: [] }), null);
assert.equal(parseRakutenSearchResponse({ error: "wrong_parameter" }), null);

const hit = parseRakutenSearchResponse({
  Items: [
    {
      Item: {
        itemName: " 獺祭 45 ",
        itemUrl: "https://item.rakuten.co.jp/example/1/",
        mediumImageUrls: [
          { imageUrl: "https://thumbnail.image.rakuten.co.jp/@0_mall/example/cabinet/a.jpg" },
        ],
      },
    },
  ],
});
assert.ok(hit);
assert.equal(hit?.name, "獺祭 45");
assert.equal(hit?.pageUrl, "https://item.rakuten.co.jp/example/1/");

assert.equal(parseRakutenSearchResponse({ Items: [{ Item: { itemName: "x" } }] }), null);

assert.equal(buildProductKeyword("獺祭", "生酒"), "獺祭 生酒");
assert.equal(buildProductKeyword("獺祭", ""), "獺祭");

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ Items: [] }), { status: 200 });

const zero = await createRakutenLookup("test-app").search("獺祭");
assert.equal(zero, null);

globalThis.fetch = async () => new Response("error", { status: 500 });
const fail = await createRakutenLookup("test-app").search("獺祭");
assert.equal(fail, null);

globalThis.fetch = originalFetch;

registerSuite("rakuten product lookup");
