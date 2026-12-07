import type { ProductListing } from "../../lib/types.ts";
import {
  classificationRelation,
  extractClassification,
  extractSakeTypes,
  extractVolumeMl,
  findTypePhrase,
  isClassificationToken,
  nfkc,
  normalizeVolumeMl,
  parsePolishingRatio,
  stripVolumeAndPolishing,
} from "./normalize.ts";
import type { ProductCandidate, ProductMatchQuery } from "./types.ts";

const SHOW_THRESHOLD = 60;
const NON_BOTTLE = ["飲み比べ", "セット", "福袋", "空瓶", "グラス", "ぐい呑"];

function compact(value: string): string {
  return nfkc(value).toLowerCase().replace(/\s+/g, "");
}

function words(value: string): string {
  return nfkc(value).trim().replace(/\s+/g, " ");
}

function labelTypeText(query: ProductMatchQuery): string {
  return query.variant.trim() ? query.variant : query.classification;
}

function queryTokens(text: string): string[] {
  return stripVolumeAndPolishing(text)
    .split(/[\s、,，・/／|｜()（）「」『』【】[\]]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0 && !isClassificationToken(token));
}

function extraTerm(query: ProductMatchQuery): string {
  const source = labelTypeText(query);
  const phrase = findTypePhrase(source);
  if (phrase) return phrase;
  const tokens = queryTokens(source);
  tokens.sort((a, b) => b.length - a.length);
  if (tokens[0]) return tokens[0];
  return words(query.classification);
}

export function buildSearchKeyword(query: ProductMatchQuery): string {
  const brand = words(query.brandName);
  if (compact(brand).length < 1) return "";
  const extra = extraTerm(query);
  if (!extra || compact(extra).length < 1 || compact(extra) === compact(brand)) return brand;
  return `${brand} ${extra}`;
}

export function scoreProductCandidate(
  query: ProductMatchQuery,
  candidate: ProductCandidate,
): number | null {
  const brand = compact(query.brandName);
  if (brand.length < 1) return null;
  if (!compact(candidate.name).includes(brand)) return null;

  let score = 40;
  const relation = classificationRelation(
    extractClassification(query.classification),
    extractClassification(candidate.name),
  );
  if (relation === "match") score += 25;
  if (relation === "conflict") score -= 50;

  const labelTypes = extractSakeTypes(labelTypeText(query));
  const productTypes = extractSakeTypes(candidate.name);
  if (labelTypes.size > 0) {
    let matched = false;
    for (const type of labelTypes) {
      if (productTypes.has(type)) matched = true;
    }
    score += matched ? 30 : -45;
  }
  let extraType = false;
  for (const type of productTypes) {
    if (!labelTypes.has(type)) extraType = true;
  }
  if (extraType) score -= 50;

  const labelPolish = parsePolishingRatio(query.polishingRatio);
  const productPolish = parsePolishingRatio(candidate.name);
  if (productPolish.ambiguous) {
    score -= 50;
  } else if (labelPolish.ratio && !labelPolish.ambiguous && productPolish.ratio) {
    score += labelPolish.ratio === productPolish.ratio ? 35 : -50;
  } else if (labelPolish.ratio && !labelPolish.ambiguous) {
    score -= 15;
  } else if (productPolish.ratio) {
    score -= 20;
  }

  const name = nfkc(candidate.name);
  if (NON_BOTTLE.some((word) => name.includes(word))) score -= 50;

  if (
    candidate.genreNames.length > 0 &&
    !candidate.genreNames.some((genre) => nfkc(genre).includes("酒"))
  ) {
    score -= 30;
  }
  return score;
}

function listingOf(candidate: ProductCandidate): ProductListing | null {
  const name = candidate.name.trim();
  const pageUrl = candidate.pageUrl.trim();
  const thumbnailUrl = candidate.thumbnailUrl.trim();
  if (!name || !pageUrl || !thumbnailUrl) return null;
  return { name, pageUrl, thumbnailUrl };
}

interface ScoredListing {
  listing: ProductListing;
  score: number;
  volumeMatch: boolean;
}

// 候補がすべて同一商品（正規化した商品名が一致）なら先頭を返す。別商品が混ざれば null。
function sameProductOrNull(entries: ScoredListing[]): ProductListing | null {
  const first = entries[0];
  if (!first) return null;
  const name = compact(first.listing.name);
  return entries.every((entry) => compact(entry.listing.name) === name) ? first.listing : null;
}

export function pickProductListing(
  query: ProductMatchQuery,
  candidates: ProductCandidate[],
): ProductListing | null {
  const labelVolume = normalizeVolumeMl(query.volumeMl);
  const shown: ScoredListing[] = [];
  for (const candidate of candidates) {
    const score = scoreProductCandidate(query, candidate);
    if (score === null || score < SHOW_THRESHOLD) continue;
    const listing = listingOf(candidate);
    if (!listing) continue;
    const volumeMatch = Boolean(labelVolume) && extractVolumeMl(candidate.name) === labelVolume;
    shown.push({ listing, score, volumeMatch });
  }
  if (shown.length < 1) return null;

  const topScore = Math.max(...shown.map((entry) => entry.score));
  const tied = shown.filter((entry) => entry.score === topScore);
  const same = sameProductOrNull(tied);
  if (same) return same;

  // 別商品が同点で並ぶ。容量一致で1商品に絞れるときだけ採用し、Yahoo の並び順には頼らない。
  return sameProductOrNull(tied.filter((entry) => entry.volumeMatch));
}
