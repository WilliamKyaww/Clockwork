/**
 * A rough token estimate (about four characters per token for English text).
 * Used only when a provider reports no usage, and always labelled as an
 * estimate in the interface.
 */
export function estimateTokens(text: string): number {
  if (text.length === 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(text.length / 4));
}
