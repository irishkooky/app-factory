import assert from "node:assert/strict";
import { testCase } from "../lib/test-case.ts";
import { lookupProductWithProviders } from "./lookup-product.ts";
import type { ProductCandidate } from "./product-lookup/types.ts";

function item(name: string): ProductCandidate {
  return {
    name,
    pageUrl: "https://store.shopping.yahoo.co.jp/example/item.html",
    thumbnailUrl: "https://example.yahoo.co.jp/image/m.jpg",
    genreNames: [],
  };
}

const label = {
  brandName: "獺祭",
  classification: "純米大吟醸",
  variant: "生酒",
  polishingRatio: "",
  volumeMl: "",
};

testCase("検索結果の先頭ではなく、種類が一致した候補を出す", async () => {
  let calls = 0;
  let keyword = "";
  const hit = await lookupProductWithProviders(label, {
    shopping: {
      search: async (input) => {
        calls += 1;
        keyword = input;
        return [item("獺祭 純米大吟醸45 720ml"), item("獺祭 純米大吟醸 生酒 720ml")];
      },
    },
  });
  assert.equal(calls, 1);
  assert.equal(keyword, "獺祭 生酒");
  assert.equal(hit?.name, "獺祭 純米大吟醸 生酒 720ml");
});

testCase("0件でも銘柄だけでは再検索しない。失敗とプロバイダ無しはnull", async () => {
  let calls = 0;
  const zero = await lookupProductWithProviders(label, {
    shopping: {
      search: async () => {
        calls += 1;
        return [];
      },
    },
  });
  assert.equal(calls, 1);
  assert.equal(zero, null);

  const fail = await lookupProductWithProviders(label, {
    shopping: {
      search: async () => {
        throw new Error("network");
      },
    },
  });
  assert.equal(fail, null);
  assert.equal(await lookupProductWithProviders(label, {}), null);
  assert.equal(
    await lookupProductWithProviders(
      { brandName: " ", classification: "", variant: "", polishingRatio: "", volumeMl: "" },
      {
        shopping: {
          search: async () => {
            throw new Error("should not search");
          },
        },
      },
    ),
    null,
  );
});
