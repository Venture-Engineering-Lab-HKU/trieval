// Checks that a quote a reading model gave really appears in the deck text.
// Same rule as the research bench: compare lowercase letters and digits only
// (any script, so non-English decks work),
// accept an exact match, or for quotes of three or more words a shared run
// covering at least 60% of the quote (PDF text often breaks lines or spacing).

const QUOTE_MATCH_SHARE = 0.6
const MIN_FUZZY_WORDS = 3

export function normalizeForQuote(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
}

/** deckText must already be normalised with normalizeForQuote. */
export function quoteFound(quote: string, normalizedDeckText: string): boolean {
  const normalizedQuote = normalizeForQuote(quote)
  if (!normalizedQuote || !normalizedDeckText) return false
  if (normalizedDeckText.includes(normalizedQuote)) return true
  if (normalizedQuote.split(' ').length < MIN_FUZZY_WORDS) return false

  // The longest shared run is at least `size` long exactly when some window of
  // the quote with that length occurs in the deck.
  const size = Math.ceil(QUOTE_MATCH_SHARE * normalizedQuote.length)
  for (let start = 0; start + size <= normalizedQuote.length; start += 1) {
    if (normalizedDeckText.includes(normalizedQuote.slice(start, start + size))) return true
  }
  return false
}
