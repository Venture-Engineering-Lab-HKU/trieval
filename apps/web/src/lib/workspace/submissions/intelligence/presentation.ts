/** Display-only projections. Saved source evidence remains unchanged. */
export function researchText(value: string) {
  return value.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/\*\*|__|`/g, '')
    .replace(/\[\.\.\.\]|\[\s*…\s*\]/g, '…').replace(/\s+/g, ' ').trim()
}
export function researchPreview(value: string, limit = 200) {
  const text = researchText(value)
  if (text.length <= limit) return text
  const sentence = text.slice(0, limit + 1).match(/^(.{45,}?[.!?])(?:\s|$)/)?.[1]
  if (sentence) return sentence
  const prefix = text.slice(0, limit - 1), space = prefix.lastIndexOf(' ')
  return `${prefix.slice(0, space > limit / 2 ? space : undefined).trimEnd()}…`
}
export function sourceHost(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}
