import type { ProductCandidate, ProductLookupProvider } from "./types.ts";

const SEARCH_URL = "https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch";

interface YahooHitImage {
  small?: string;
  medium?: string;
}

interface YahooGenre {
  name?: string;
}

interface YahooHit {
  name?: string;
  url?: string;
  image?: YahooHitImage;
  genreCategory?: YahooGenre;
  parentGenreCategories?: YahooGenre[];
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

function genreNamesOf(hit: YahooHit): string[] {
  const names: string[] = [];
  const own = hit.genreCategory?.name;
  if (typeof own === "string" && own.trim()) names.push(own.trim());
  if (!Array.isArray(hit.parentGenreCategories)) return names;
  for (const genre of hit.parentGenreCategories) {
    const name = genre?.name;
    if (typeof name === "string" && name.trim()) names.push(name.trim());
  }
  return names;
}

export function parseYahooItemSearchResponse(json: unknown): ProductCandidate[] {
  if (!json || typeof json !== "object") return [];
  const body = json as YahooSearchResponse;
  if (body.Error) return [];
  const hits = Array.isArray(body.hits) ? body.hits : [];
  const candidates: ProductCandidate[] = [];
  for (const hit of hits) {
    const name = typeof hit?.name === "string" ? hit.name.trim() : "";
    const pageUrl = typeof hit?.url === "string" ? hit.url.trim() : "";
    const thumbnailUrl = pickThumbnail(hit ?? {});
    if (!name || !pageUrl || !thumbnailUrl) continue;
    candidates.push({ name, pageUrl, thumbnailUrl, genreNames: genreNamesOf(hit) });
  }
  return candidates;
}

export function createYahooShoppingLookup(clientId: string): ProductLookupProvider {
  const appid = clientId.trim();
  return {
    async search(keyword: string): Promise<ProductCandidate[]> {
      const q = keyword.trim();
      if (!q || !appid) return [];
      const url = new URL(SEARCH_URL);
      url.searchParams.set("appid", appid);
      url.searchParams.set("query", q);
      url.searchParams.set("results", "20");
      url.searchParams.set("start", "1");
      url.searchParams.set("image_size", "146");
      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
      if (!res.ok) return [];
      const json = await res.json().catch(() => null);
      return parseYahooItemSearchResponse(json);
    },
  };
}
