import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MantineProvider } from "@mantine/core";
import { testCase } from "../lib/test-case.ts";
import { theme } from "../theme.ts";
import type { ProductListing, SakeRecord } from "../lib/types.ts";
import { EntryDetailContent, type EntryDetailHandlers } from "./EntryDetailContent.tsx";

const handlers: EntryDetailHandlers = {
  onRating: () => {},
  onDryness: () => {},
  onMemoChange: () => {},
  onMemoFocus: () => {},
  onMemoBlur: () => {},
  onRetryAnalysis: () => {},
  onDelete: () => {},
};

const listing: ProductListing = {
  name: "獺祭 純米大吟醸45",
  pageUrl: "https://store.shopping.yahoo.co.jp/example/dassai.html",
  thumbnailUrl: "https://example.invalid/dassai.jpg",
};

function record(productListing: ProductListing | null | undefined): SakeRecord {
  const blob = new Blob(["x"], { type: "image/jpeg" });
  return {
    id: "entry-1",
    createdAt: 1,
    updatedAt: 1,
    rating: null,
    dryness: null,
    memo: "",
    label: {
      brandName: "獺祭",
      brewery: "旭酒造",
      classification: "純米大吟醸",
      variant: "ひやおろし",
      region: "山口県",
      tasteHints: "香りが高い",
      polishingRatio: "45",
      volumeMl: "720",
    },
    analysisStatus: "done",
    analysisError: "",
    productListing,
    imageMime: "image/jpeg",
    thumbMime: "image/jpeg",
    image: blob,
    thumb: blob,
  };
}

function renderDetail(productListing: ProductListing | null | undefined): string {
  return renderToStaticMarkup(
    createElement(
      MantineProvider,
      { theme, forceColorScheme: "light" },
      createElement(EntryDetailContent, {
        record: record(productListing),
        memo: "",
        imageUrl: null,
        handlers,
        showHeading: false,
      }),
    ),
  );
}

function paperInner(html: string): string {
  const start = html.indexOf("mantine-Paper-root");
  assert.ok(start >= 0, "銘柄カードが無い");
  assert.equal(html.split("mantine-Paper-root").length - 1, 1);
  assert.equal(html.includes("mantine-Card-root"), false);
  const open = html.lastIndexOf("<div", start);
  assert.ok(open >= 0);
  const tags = /<\/?div\b[^>]*>/g;
  tags.lastIndex = open;
  let depth = 0;
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) return html.slice(open, match.index + match[0].length);
    } else {
      depth += 1;
    }
  }
  assert.fail("銘柄カードが閉じない");
}

testCase("商品があるとき、銘柄と商品とクレジットが1枚のカードに並ぶ", () => {
  const html = renderDetail(listing);
  const card = paperInner(html);
  const brandAt = card.indexOf("獺祭");
  const breweryAt = card.indexOf("旭酒造");
  const badgeAt = card.indexOf("純米大吟醸");
  const variantAt = card.indexOf("ひやおろし");
  const hintsAt = card.indexOf("香りが高い");
  const ruleAt = card.indexOf('role="separator"');
  const photoAt = card.indexOf(listing.thumbnailUrl);
  const nameAt = card.indexOf(listing.name);
  const linkAt = card.indexOf("商品ページを見る");
  const hrefAt = card.indexOf(listing.pageUrl);
  const creditAt = card.indexOf("Webサービス by Yahoo! JAPAN");
  const creditHrefAt = card.indexOf("https://developer.yahoo.co.jp/sitemap/");
  for (const at of [
    brandAt,
    breweryAt,
    badgeAt,
    variantAt,
    hintsAt,
    ruleAt,
    photoAt,
    nameAt,
    linkAt,
    hrefAt,
    creditAt,
    creditHrefAt,
  ]) {
    assert.ok(at >= 0);
  }
  assert.ok(brandAt < breweryAt);
  assert.ok(card.indexOf("</h2>") < breweryAt);
  assert.equal(card.slice(card.indexOf("<h2"), card.indexOf("</h2>")).includes("旭酒造"), false);
  assert.ok(breweryAt < badgeAt);
  assert.ok(badgeAt < variantAt);
  assert.ok(variantAt < ruleAt);
  assert.ok(ruleAt < photoAt);
  assert.ok(photoAt < nameAt);
  assert.ok(nameAt < linkAt);
  assert.ok(linkAt < hintsAt);
  assert.ok(hintsAt < creditAt);
  assert.equal(card.split('role="separator"').length - 1, 1);
});

testCase("商品が null のとき、銘柄カードだけで区切りもクレジットも出さない", () => {
  const html = renderDetail(null);
  const card = paperInner(html);
  assert.ok(card.includes("獺祭"));
  assert.ok(card.includes("旭酒造"));
  assert.ok(card.includes("純米大吟醸"));
  assert.ok(card.includes("ひやおろし"));
  assert.ok(card.includes("香りが高い"));
  assert.equal(card.includes('role="separator"'), false);
  assert.equal(card.includes("商品ページを見る"), false);
  assert.equal(card.includes("Webサービス by Yahoo! JAPAN"), false);
  assert.equal(card.includes(listing.thumbnailUrl), false);
  assert.equal(html.includes('role="separator"'), false);
  assert.equal(html.includes("Webサービス by Yahoo! JAPAN"), false);
});

testCase("商品が未取得のとき、銘柄カードだけで区切りもクレジットも出さない", () => {
  const html = renderDetail(undefined);
  const card = paperInner(html);
  assert.ok(card.includes("獺祭"));
  assert.ok(card.includes("香りが高い"));
  assert.equal(card.includes('role="separator"'), false);
  assert.equal(card.includes("商品ページを見る"), false);
  assert.equal(card.includes("Webサービス by Yahoo! JAPAN"), false);
  assert.equal(html.includes("developer.yahoo.co.jp"), false);
});
