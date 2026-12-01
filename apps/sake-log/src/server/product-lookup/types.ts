export interface ProductMatchQuery {
  brandName: string;
  classification: string;
  variant: string;
  polishingRatio: string;
  volumeMl: string;
}

export interface ProductCandidate {
  name: string;
  pageUrl: string;
  thumbnailUrl: string;
  genreNames: string[];
}

export interface ProductLookupProvider {
  search(keyword: string): Promise<ProductCandidate[]>;
}
