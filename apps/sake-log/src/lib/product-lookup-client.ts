import { getSakeRecord, updateSakeRecord } from "./db.ts";
import { notifySakeChanges } from "./run-analysis.ts";
import { lookupSakeProduct } from "../server/lookup-product";

/** 解析後など、未試行のエントリだけ1回商品検索する */
export async function ensureProductListing(id: string): Promise<void> {
  const current = await getSakeRecord(id);
  if (!current) return;
  if (current.analysisStatus !== "done") return;
  if (current.productListing !== undefined) return;
  const { brandName, variant } = current.label;
  if (!brandName.trim()) {
    await updateSakeRecord(id, { productListing: null });
    return;
  }
  try {
    const listing = await lookupSakeProduct({ data: { brandName, variant } });
    await updateSakeRecord(id, { productListing: listing ?? null });
  } catch {
    await updateSakeRecord(id, { productListing: null });
  } finally {
    notifySakeChanges();
  }
}
