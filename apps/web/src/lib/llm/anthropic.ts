/* eslint-disable @typescript-eslint/no-explicit-any */

function parseJson(content: string): any {
  try {
    return JSON.parse(content)
  } catch {
    const fencedJsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
    if (fencedJsonMatch?.[1]) return JSON.parse(fencedJsonMatch[1])

    const objectMatch = content.match(/\{[\s\S]*\}/)
    if (objectMatch) return JSON.parse(objectMatch[0])
    throw new Error('Invalid JSON response from Anthropic')
  }
}

export async function evaluateWithAnthropic(
  prompt: string,
  model = 'claude-sonnet-4-20250514',
  schema?: any,
): Promise<any> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY || '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 2000,
      system: [
        'You are a venture capital judge evaluating startup pitch decks.',
        'Respond only with valid JSON and no markdown.',
        schema ? `The response must follow this JSON schema:\n${JSON.stringify(schema)}` : '',
      ].filter(Boolean).join('\n\n'),
      messages: [{ role: 'user', content: prompt }],
    }),
  })

  if (!response.ok) throw new Error(`Anthropic API error: ${response.status}`)

  const data = await response.json()
  const content = data.content?.find((part: any) => part?.type === 'text')?.text
  if (!content) throw new Error('No response from Anthropic')
  return parseJson(content)
}
