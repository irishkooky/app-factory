export interface SakeLabelInfo {
  brandName: string;
  brewery: string;
  classification: string;
  variant: string;
  region: string;
  tasteHints: string;
  polishingRatio: string;
  volumeMl: string;
}

export const EMPTY_LABEL: SakeLabelInfo = {
  brandName: "",
  brewery: "",
  classification: "",
  variant: "",
  region: "",
  tasteHints: "",
  polishingRatio: "",
  volumeMl: "",
};

export type AnalysisStatus = "pending" | "done" | "failed";

export type Dryness = 1 | 2 | 3 | 4 | 5;

/** 商品カード用（Yahoo 等の画像 URL のみ保存。再圧縮・ローカルコピーしない）。未取得・0件は null */
export interface ProductListing {
  name: string;
  pageUrl: string;
  thumbnailUrl: string;
}

export interface SakeRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  rating: number | null;
  dryness: Dryness | null;
  memo: string;
  label: SakeLabelInfo;
  analysisStatus: AnalysisStatus;
  analysisError: string;
  productListing: ProductListing | null | undefined;
  imageMime: string;
  thumbMime: string;
  image: Blob;
  thumb: Blob;
}

export type RatingFilter = "all" | "4plus" | "3plus" | "5only";
