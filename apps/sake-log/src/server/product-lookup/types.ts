import type { ProductListing } from "../../lib/types.ts";

export interface ProductLookupProvider {
  search(keyword: string): Promise<ProductListing | null>;
}
