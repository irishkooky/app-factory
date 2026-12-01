import { createServerFn } from "@tanstack/react-start";
import type { ProductListing } from "../lib/types.ts";
import { buildSearchKeyword, pickProductListing } from "./product-lookup/match.ts";
import type { ProductLookupProvider, ProductMatchQuery } from "./product-lookup/types.ts";
import { createYahooShoppingLookup } from "./product-lookup/yahoo.ts";

export interface LookupProductInput extends ProductMatchQuery {}

async function readYahooClientId(): Promise<string | null> {
  const { env } = await import("cloudflare:workers");
  const id = Reflect.get(env, "YAHOO_CLIENT_ID");
  if (typeof id !== "string" || id.trim() === "") return null;
  return id.trim();
}

function emptyQuery(): ProductMatchQuery {
  return { brandName: "", classification: "", variant: "", polishingRatio: "", volumeMl: "" };
}

/** テストや差し替え用にプロバイダを注入できる。検索は1回だけで、0件でも銘柄だけに落とさない */
export async function lookupProductWithProviders(
  input: LookupProductInput,
  providers: { shopping?: ProductLookupProvider },
): Promise<ProductListing | null> {
  const keyword = buildSearchKeyword(input);
  if (!keyword) return null;
  const shopping = providers.shopping;
  if (!shopping) return null;
  try {
    const candidates = await shopping.search(keyword);
    return pickProductListing(input, candidates);
  } catch {
    return null;
  }
}

function validateInput(data: LookupProductInput): LookupProductInput {
  const raw: unknown = data;
  if (!raw || typeof raw !== "object") return emptyQuery();
  const record = raw as Record<string, unknown>;
  const str = (key: string) => (typeof record[key] === "string" ? record[key] : "");
  return {
    brandName: str("brandName"),
    classification: str("classification"),
    variant: str("variant"),
    polishingRatio: str("polishingRatio"),
    volumeMl: str("volumeMl"),
  };
}

export const lookupSakeProduct = createServerFn({ method: "POST" })
  .validator(validateInput)
  .handler(async ({ data }) => {
    const clientId = await readYahooClientId();
    if (!clientId) return null;
    return lookupProductWithProviders(data, { shopping: createYahooShoppingLookup(clientId) });
  });
