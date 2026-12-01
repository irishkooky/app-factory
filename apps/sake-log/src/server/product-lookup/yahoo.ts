import type { ProductListing } from "../../lib/types.ts";
import type { ProductLookupProvider } from "./types.ts";
import { buildProductKeyword } from "./keyword.ts";

export { buildProductKeyword };

const SEARCH_URL = "https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch";

interface YahooHitImage {
  small?: string;
  medium?: string;
}

interface YahooHit {
  name?: string;
  url?: string;
  image?: YahooHitImage;
}

interface YahooSearchResponse {
  hits?: YahooHit[];
  Error?: { Message?: string };
}

function pickThumbnail(hit: YahooHit): string {
  const medium = hit.image?.medium;
  if (typeof medium === "string" && medium.trim()) return medium.trim();
  const small = hit.image?.small;
  if (typeof small === "string" && small.trim()) return small.trim();
  return "";
}

export function parseYahooItemSearchResponse(json: unknown): ProductListing | null {
  if (!json || typeof json !== "object") return null;
  const body = json as YahooSearchResponse;
  if (body.Error) return null;
  const first = body.hits?.[0];
  if (!first) return null;
  const name = typeof first.name === "string" ? first.name.trim() : "";
  const pageUrl = typeof first.url === "string" ? first.url.trim() : "";
  const thumbnailUrl = pickThumbnail(first);
  if (!name || !pageUrl || !thumbnailUrl) return null;
  return { name, pageUrl, thumbnailUrl };
}

export function createYahooShoppingLookup(clientId: string): ProductLookupProvider {
  const appid = clientId.trim();
  return {
    async search(keyword: string): Promise<ProductListing | null> {
      const q = keyword.trim();
      if (!q || !appid) return null;
      const url = new URL(SEARCH_URL);
      url.searchParams.set("appid", appid);
      url.searchParams.set("query", q);
      url.searchParams.set("results", "1");
      url.searchParams.set("start", "1");
      url.searchParams.set("image_size", "146");
      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
      if (!res.ok) return null;
      const json = await res.json().catch(() => null);
      return parseYahooItemSearchResponse(json);
    },
  };
}
