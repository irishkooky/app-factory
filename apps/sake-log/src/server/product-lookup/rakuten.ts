import type { ProductListing } from "../../lib/types.ts";
import type { ProductLookupProvider } from "./types.ts";

const SEARCH_URL = "https://app.rakuten.co.jp/services/api/IchibaItem/Search/20170706";

interface RakutenItem {
  itemName?: string;
  itemUrl?: string;
  mediumImageUrls?: { imageUrl?: string }[];
}

interface RakutenSearchResponse {
  Items?: { Item: RakutenItem }[];
  error?: string;
  error_description?: string;
}

export function parseRakutenSearchResponse(json: unknown): ProductListing | null {
  if (!json || typeof json !== "object") return null;
  const body = json as RakutenSearchResponse;
  if (body.error) return null;
  const first = body.Items?.[0]?.Item;
  if (!first) return null;
  const name = typeof first.itemName === "string" ? first.itemName.trim() : "";
  const pageUrl = typeof first.itemUrl === "string" ? first.itemUrl.trim() : "";
  const thumb = first.mediumImageUrls?.[0]?.imageUrl;
  const thumbnailUrl = typeof thumb === "string" ? thumb.trim() : "";
  if (!name || !pageUrl || !thumbnailUrl) return null;
  return { name, pageUrl, thumbnailUrl };
}

export function buildProductKeyword(brandName: string, variant: string): string {
  return [brandName, variant]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

export function createRakutenLookup(appId: string): ProductLookupProvider {
  const applicationId = appId.trim();
  return {
    async search(keyword: string): Promise<ProductListing | null> {
      const q = keyword.trim();
      if (!q || !applicationId) return null;
      const url = new URL(SEARCH_URL);
      url.searchParams.set("applicationId", applicationId);
      url.searchParams.set("keyword", q);
      url.searchParams.set("hits", "1");
      url.searchParams.set("sort", "standard");
      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
      if (!res.ok) return null;
      const json = await res.json().catch(() => null);
      return parseRakutenSearchResponse(json);
    },
  };
}
