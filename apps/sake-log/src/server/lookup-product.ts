import { createServerFn } from "@tanstack/react-start";
import { buildProductKeyword, createYahooShoppingLookup } from "./product-lookup/yahoo.ts";
import type { ProductListing } from "../lib/types.ts";
import type { ProductLookupProvider } from "./product-lookup/types.ts";

export interface LookupProductInput {
  brandName: string;
  variant: string;
}

async function readYahooClientId(): Promise<string | null> {
  const { env } = await import("cloudflare:workers");
  const id = Reflect.get(env, "YAHOO_CLIENT_ID");
  if (typeof id !== "string" || id.trim() === "") return null;
  return id.trim();
}

/** テストや差し替え用にプロバイダを注入できる */
export async function lookupProductWithProviders(
  input: LookupProductInput,
  providers: { shopping?: ProductLookupProvider },
): Promise<ProductListing | null> {
  const keyword = buildProductKeyword(input.brandName, input.variant);
  if (!keyword) return null;
  const shopping = providers.shopping;
  if (!shopping) return null;
  try {
    return await shopping.search(keyword);
  } catch {
    return null;
  }
}

function validateInput(data: LookupProductInput): LookupProductInput {
  const raw: unknown = data;
  if (!raw || typeof raw !== "object") return { brandName: "", variant: "" };
  const r = raw as Record<string, unknown>;
  return {
    brandName: typeof r.brandName === "string" ? r.brandName : "",
    variant: typeof r.variant === "string" ? r.variant : "",
  };
}

export const lookupSakeProduct = createServerFn({ method: "POST" })
  .validator(validateInput)
  .handler(async ({ data }) => {
    const clientId = await readYahooClientId();
    if (!clientId) return null;
    return lookupProductWithProviders(data, { shopping: createYahooShoppingLookup(clientId) });
  });
