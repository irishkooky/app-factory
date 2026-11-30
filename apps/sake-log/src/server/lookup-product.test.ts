import assert from "node:assert/strict";
import { lookupProductWithProviders } from "./lookup-product.ts";
import { registerSuite } from "../lib/test-case.ts";

const hit = await lookupProductWithProviders(
  { brandName: "獺祭", variant: "生酒" },
  {
    shopping: {
      search: async () => ({
        name: "獺祭 生酒",
        pageUrl: "https://store.shopping.yahoo.co.jp/example/item.html",
        thumbnailUrl: "https://example.yahoo.co.jp/image/m.jpg",
      }),
    },
  },
);
assert.ok(hit);
assert.equal(hit?.name, "獺祭 生酒");

const zero = await lookupProductWithProviders(
  { brandName: "獺祭", variant: "" },
  { shopping: { search: async () => null } },
);
assert.equal(zero, null);

const fail = await lookupProductWithProviders(
  { brandName: "獺祭", variant: "" },
  {
    shopping: {
      search: async () => {
        throw new Error("network");
      },
    },
  },
);
assert.equal(fail, null);

const noProvider = await lookupProductWithProviders({ brandName: "獺祭", variant: "" }, {});
assert.equal(noProvider, null);

registerSuite("lookup product");
