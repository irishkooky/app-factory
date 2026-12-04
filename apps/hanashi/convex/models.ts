// フロント（src/lib/models.ts）と同じ一覧。Convex 関数は src を import しないので複製する
export const MODEL_IDS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;
export type ModelId = (typeof MODEL_IDS)[number];
export const DEFAULT_MODEL: ModelId = "claude-opus-5-5";

export function toModelId(value: string): ModelId {
  return (MODEL_IDS as readonly string[]).includes(value) ? (value as ModelId) : DEFAULT_MODEL;
}
