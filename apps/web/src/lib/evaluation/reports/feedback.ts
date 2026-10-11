// Historical reviewer feedback punctuation; preserve falsy filtering and text.
export function joinFeedback(value: string[] | null | undefined): string {
  return Array.isArray(value) ? value.filter(Boolean).join('. ') : ''
}
