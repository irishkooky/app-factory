const KANJI_DIGIT: Record<string, number> = {
  〇: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const CLASSIFICATIONS = [
  "純米大吟醸",
  "特別本醸造",
  "純米吟醸",
  "特別純米",
  "大吟醸",
  "本醸造",
  "普通酒",
  "純米",
  "吟醸",
].sort((a, b) => b.length - a.length);

/** 左が粗く、右が細かい。同一配列だけが同一系統 */
const CLASSIFICATION_LINES: readonly (readonly string[])[] = [
  ["吟醸", "大吟醸", "純米大吟醸"],
  ["吟醸", "純米吟醸"],
  ["純米", "特別純米"],
  ["純米", "純米吟醸"],
  ["純米", "純米大吟醸"],
  ["本醸造", "特別本醸造"],
  ["普通酒"],
];

interface TypePhrase {
  phrase: string;
  types: string[];
}

const TYPE_PHRASES: TypePhrase[] = [
  { phrase: "スパークリング", types: ["スパークリング"] },
  { phrase: "ひやおろし", types: ["ひやおろし"] },
  { phrase: "うすにごり", types: ["うすにごり"] },
  { phrase: "しぼりたて", types: ["生酒"] },
  { phrase: "おりがらみ", types: ["おりがらみ"] },
  { phrase: "にごり酒", types: ["にごり"] },
  { phrase: "秋あがり", types: ["ひやおろし"] },
  { phrase: "秋上がり", types: ["ひやおろし"] },
  { phrase: "生原酒", types: ["生酒", "原酒"] },
  { phrase: "生貯蔵", types: ["生貯蔵"] },
  { phrase: "薄濁り", types: ["うすにごり"] },
  { phrase: "にごり", types: ["にごり"] },
  { phrase: "生酒", types: ["生酒"] },
  { phrase: "生詰", types: ["生詰"] },
  { phrase: "生酛", types: ["生酛"] },
  { phrase: "原酒", types: ["原酒"] },
  { phrase: "濁り", types: ["にごり"] },
  { phrase: "冷卸", types: ["ひやおろし"] },
  { phrase: "発泡", types: ["スパークリング"] },
].sort((a, b) => b.phrase.length - a.phrase.length);

export interface PolishingParse {
  ratio: string;
  ambiguous: boolean;
}

export type ClassificationRelation = "match" | "conflict" | "neutral";

export function nfkc(value: string): string {
  return value.normalize("NFKC");
}

function blankMatch(input: string, pattern: RegExp): string {
  return input.replace(pattern, (full) => " ".repeat(full.length));
}

function blankVolumes(input: string): string {
  let work = blankMatch(input, /(\d+(?:\.\d+)?)\s*ml\b/gi);
  work = blankMatch(work, /(\d+(?:\.\d+)?)\s*l\b/gi);
  work = blankMatch(work, /四合|一升/g);
  return work;
}

function pushRatio(target: number[], raw: string): void {
  const value = Number(raw);
  if (value >= 1 && value <= 99) target.push(value);
}

export function parsePolishingRatio(text: string): PolishingParse {
  const source = nfkc(text);
  if (!source.trim()) return { ratio: "", ambiguous: false };
  let work = blankVolumes(source);
  const marked: number[] = [];
  work = work.replace(
    /([〇一二三四五六七八九])割(?:([〇一二三四五六七八九])分)?/g,
    (full, wari: string, bu?: string) => {
      const value = (KANJI_DIGIT[wari] ?? 0) * 10 + (bu ? (KANJI_DIGIT[bu] ?? 0) : 0);
      if (value >= 1 && value <= 99) marked.push(value);
      return " ".repeat(full.length);
    },
  );
  work = work.replace(/(?<!\d)(\d{1,2})(?!\d)\s*%/g, (full, digits: string) => {
    pushRatio(marked, digits);
    return " ".repeat(full.length);
  });
  work = work.replace(
    /(?:精米歩合|精米|磨き)\s*(?<!\d)(\d{1,2})(?!\d)/g,
    (full, digits: string) => {
      pushRatio(marked, digits);
      return " ".repeat(full.length);
    },
  );
  if (marked.length > 0) {
    const distinct = new Set(marked);
    if (distinct.size > 1) return { ratio: "", ambiguous: true };
    return { ratio: String([...distinct][0]), ambiguous: false };
  }
  const bare: number[] = [];
  for (const match of work.matchAll(/(?<!\d)(\d{2})(?!\d)/g)) {
    pushRatio(bare, match[1] ?? "");
  }
  const distinctBare = new Set(bare);
  if (distinctBare.size > 1) return { ratio: "", ambiguous: true };
  if (distinctBare.size === 1) return { ratio: String([...distinctBare][0]), ambiguous: false };
  return { ratio: "", ambiguous: false };
}

export function extractVolumeMl(text: string): string {
  const source = nfkc(text);
  const found = new Set<string>();
  for (const match of source.matchAll(/(\d+(?:\.\d+)?)\s*ml\b/gi)) {
    const amount = Number(match[1]);
    if (Number.isFinite(amount) && amount > 0) found.add(String(Math.round(amount)));
  }
  for (const match of source.matchAll(/(\d+(?:\.\d+)?)\s*l\b/gi)) {
    const amount = Number(match[1]) * 1000;
    if (Number.isFinite(amount) && amount > 0) found.add(String(Math.round(amount)));
  }
  if (source.includes("四合")) found.add("720");
  if (source.includes("一升")) found.add("1800");
  if (found.size !== 1) return "";
  return [...found][0] ?? "";
}

export function normalizeVolumeMl(raw: string): string {
  const source = nfkc(raw).trim();
  if (!source) return "";
  if (/^\d+$/.test(source)) {
    const amount = Number(source);
    if (amount > 0) return String(amount);
  }
  return extractVolumeMl(source);
}

export function extractClassification(text: string): string {
  const source = nfkc(text);
  for (const name of CLASSIFICATIONS) {
    if (source.includes(name)) return name;
  }
  return "";
}

export function classificationRelation(label: string, product: string): ClassificationRelation {
  if (!label || !product) return "neutral";
  if (label === product) return "match";
  for (const line of CLASSIFICATION_LINES) {
    const labelAt = line.indexOf(label);
    const productAt = line.indexOf(product);
    if (labelAt < 0 || productAt < 0) continue;
    if (productAt > labelAt) return "conflict";
    return "neutral";
  }
  return "conflict";
}

export function extractSakeTypes(text: string): Set<string> {
  const source = nfkc(text);
  const found = new Set<string>();
  let index = 0;
  while (index < source.length) {
    const hit = TYPE_PHRASES.find((entry) => source.startsWith(entry.phrase, index));
    if (!hit) {
      index += 1;
      continue;
    }
    for (const type of hit.types) found.add(type);
    index += hit.phrase.length;
  }
  return found;
}

/** 辞書に載っている表記そのもの。同義語へは置き換えない */
export function findTypePhrase(text: string): string {
  const source = nfkc(text);
  let best: { phrase: string; index: number } | null = null;
  for (const entry of TYPE_PHRASES) {
    const index = source.indexOf(entry.phrase);
    if (index < 0) continue;
    if (
      !best ||
      entry.phrase.length > best.phrase.length ||
      (entry.phrase.length === best.phrase.length && index < best.index)
    ) {
      best = { phrase: entry.phrase, index };
    }
  }
  return best?.phrase ?? "";
}

export function stripVolumeAndPolishing(text: string): string {
  let work = nfkc(text);
  work = work.replace(/(\d+(?:\.\d+)?)\s*ml\b/gi, " ");
  work = work.replace(/(\d+(?:\.\d+)?)\s*l\b/gi, " ");
  work = work.replace(/四合|一升/g, " ");
  work = work.replace(/[〇一二三四五六七八九]割(?:[〇一二三四五六七八九]分)?/g, " ");
  work = work.replace(/(?:精米歩合|精米|磨き)/g, " ");
  work = work.replace(/(?<!\d)(\d{1,2})(?!\d)\s*%/g, " ");
  work = work.replace(/(?<!\d)\d{2}(?!\d)/g, " ");
  return work;
}

export function isClassificationToken(token: string): boolean {
  const name = extractClassification(token);
  if (!name) return false;
  const rest = nfkc(token).replace(name, "").replace(/\s/g, "");
  return rest.length === 0;
}
