import { ConvexError } from 'convex/values'

/** Convex の本番はふつうの Error の文言を隠すので、利用者向けの文言は ConvexError の data で受け取る */
export function errorMessage(err: unknown, fallback: string) {
  if (err instanceof ConvexError && typeof err.data === 'string') return err.data
  return fallback
}
