/** Common words that would match almost every memory. */
const STOP_WORDS = new Set([
  'about',
  'after',
  'all',
  'also',
  'and',
  'any',
  'are',
  'because',
  'been',
  'before',
  'but',
  'can',
  'could',
  'did',
  'does',
  'each',
  'for',
  'from',
  'had',
  'has',
  'have',
  'her',
  'his',
  'how',
  'into',
  'its',
  'just',
  'make',
  'more',
  'not',
  'now',
  'our',
  'out',
  'please',
  'should',
  'some',
  'than',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'use',
  'was',
  'were',
  'what',
  'when',
  'where',
  'which',
  'while',
  'who',
  'why',
  'will',
  'with',
  'would',
  'you',
  'your',
]);

/**
 * Builds an FTS5 query from free text: distinct words of three or more letters
 * or digits, without stop words, each quoted as a string literal and joined
 * with OR. Quoting makes every term inert, so text cannot inject FTS syntax.
 * Returns null when nothing searchable is left.
 */
export function ftsQuery(text: string, maxTerms = 12): string | null {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const terms = [...new Set(words.filter((word) => !STOP_WORDS.has(word)))].slice(0, maxTerms);
  return terms.length > 0 ? terms.map((term) => `"${term}"`).join(' OR ') : null;
}
