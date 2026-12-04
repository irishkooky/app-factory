export const MODELS = [
  { value: 'claude-opus-5-5', label: 'Opus 5.5（賢い）' },
  { value: 'claude-sonnet-5-5', label: 'Sonnet 5.5（バランス）' },
  { value: 'claude-haiku-5-5', label: 'Haiku 5.5（速い）' },
] as const

export type ModelId = (typeof MODELS)[number]['value']

export const DEFAULT_MODEL: ModelId = 'claude-opus-5-5'

export function isModelId(value: unknown): value is ModelId {
  return MODELS.some((m) => m.value === value)
}
