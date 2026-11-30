import { createServerFn } from "@tanstack/react-start";
import { buildProductKeyword, createRakutenLookup } from "./product-lookup/rakuten.ts";
import type { ProductListing } from "../lib/types.ts";

export interface LookupProductInput {
  brandName: string;
  variant: string;
}

async function readRakutenAppId(): Promise<string | null> {
  const { env } = await import("cloudflare:workers");
  const id = Reflect.get(env, "RAKUTEN_APP_ID");
  if (typeof id !== "string" || id.trim() === "") return null;
  return id.trim();
}

/** テストや差し替え用にプロバイダを注入できる */
export async function lookupProductWithProviders(
  input: LookupProductInput,
  providers: { rakuten?: ReturnType<typeof createRakutenLookup> },
): Promise<ProductListing | null> {
  const keyword = buildProductKeyword(input.brandName, input.variant);
  if (!keyword) return null;
  const rakuten = providers.rakuten;
  if (!rakuten) return null;
  try {
    return await rakuten.search(keyword);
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
    const appId = await readRakutenAppId();
    if (!appId) return null;
    return lookupProductWithProviders(data, { rakuten: createRakutenLookup(appId) });
  });
