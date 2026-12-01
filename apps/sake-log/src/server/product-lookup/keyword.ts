export function buildProductKeyword(brandName: string, variant: string): string {
  return [brandName, variant]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}
