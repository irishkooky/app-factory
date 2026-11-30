import assert from "node:assert/strict";
import {
  buildProductKeyword,
  createYahooShoppingLookup,
  parseYahooItemSearchResponse,
} from "./yahoo.ts";
import { registerSuite } from "../../lib/test-case.ts";

assert.equal(parseYahooItemSearchResponse(null), null);
assert.equal(parseYahooItemSearchResponse({ hits: [] }), null);
assert.equal(parseYahooItemSearchResponse({ Error: { Message: "auth" } }), null);

const hit = parseYahooItemSearchResponse({
  hits: [
    {
      name: " 獺祭 45 ",
      url: "https://store.shopping.yahoo.co.jp/example/item.html",
      image: {
        medium: "https://example.yahoo.co.jp/image/m.jpg",
        small: "https://example.yahoo.co.jp/image/s.jpg",
      },
    },
  ],
});
assert.ok(hit);
assert.equal(hit?.name, "獺祭 45");
assert.equal(hit?.thumbnailUrl, "https://example.yahoo.co.jp/image/m.jpg");

assert.equal(
  parseYahooItemSearchResponse({ hits: [{ name: "x", url: "https://example/" }] }),
  null,
);

assert.equal(buildProductKeyword("獺祭", "生酒"), "獺祭 生酒");

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ hits: [] }), { status: 200 });
const zero = await createYahooShoppingLookup("test-client").search("獺祭");
assert.equal(zero, null);

globalThis.fetch = async () => new Response("error", { status: 500 });
const fail = await createYahooShoppingLookup("test-client").search("獺祭");
assert.equal(fail, null);

globalThis.fetch = originalFetch;

registerSuite("yahoo product lookup");
