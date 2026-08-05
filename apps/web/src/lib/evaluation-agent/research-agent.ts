import type { DeckEvidence, ResearchEvidence, ResearchQueryResult } from './types'

function buildResearchQueries(evidence: DeckEvidence): string[] {
  const startup = evidence.startup_name && evidence.startup_name !== 'Unknown' ? evidence.startup_name : ''
  const market = evidence.market && evidence.market !== 'Not stated' ? evidence.market : ''
  const problem = evidence.problem && evidence.problem !== 'Not stated' ? evidence.problem : ''
  const businessModel = evidence.business_model && evidence.business_model !== 'Not stated' ? evidence.business_model : ''

  return Array.from(new Set([
    startup ? `${startup} startup funding traction competitors` : '',
    market ? `${market} market size growth competitors` : '',
    problem ? `${problem} industry report customer pain point` : '',
    businessModel ? `${businessModel} business model unit economics competitors` : '',
  ].filter(Boolean))).slice(0, 4)
}

export async function runResearchAgent(evidence: DeckEvidence): Promise<ResearchEvidence | null> {
  const apiKey = process.env.TAVILY_API_KEY
  if (!apiKey) return null

  const startedAt = performance.now()
  const queries = buildResearchQueries(evidence)
  if (queries.length === 0) {
    return {
      duration_ms: 0,
      queries: [],
      evidence_text: 'No external research queries could be generated from the pitch deck.',
    }
  }

  const results = await Promise.all(
    queries.map(async (query): Promise<ResearchQueryResult> => {
      const response = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          query,
          topic: 'general',
          search_depth: 'advanced',
          chunks_per_source: 3,
          include_answer: 'advanced',
          max_results: 3,
        }),
      })

      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(payload?.error || payload?.message || `Internet research failed with ${response.status}`)
      }

      return {
        query,
        answer: typeof payload?.answer === 'string' ? payload.answer : '',
        results: Array.isArray(payload?.results) ? payload.results.slice(0, 3) : [],
      }
    })
  )

  const evidenceText = results.map((item, index) => {
    const sources = item.results.map((source, sourceIndex) => {
      return `${sourceIndex + 1}. ${source.title || 'Untitled'} - ${source.url || 'No URL'}\n${source.content || 'No snippet'}`
    }).join('\n')

    return `Research query ${index + 1}: ${item.query}
Answer: ${item.answer || 'No direct answer returned.'}
Sources:
${sources || 'No sources returned.'}`
  }).join('\n\n')

  return {
    duration_ms: Math.round(performance.now() - startedAt),
    queries: results,
    evidence_text: evidenceText,
  }
}
