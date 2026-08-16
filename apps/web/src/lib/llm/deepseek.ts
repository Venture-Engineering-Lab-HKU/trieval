/* eslint-disable @typescript-eslint/no-explicit-any */
// DeepSeek API integration (fallback)
// NOTE: DeepSeek only supports {type: 'json_object'}, NOT json_schema
export async function evaluateWithDeepSeek(prompt: string, _schema?: any, model = 'deepseek-v4-flash'): Promise<any> {
  try {
    const requestBody: any = {
      model,
      messages: [
        {
          role: "system",
          content: "You are a venture capital judge evaluating startup pitch decks. Respond only with valid JSON."
        },
        {
          role: "user",
          content: prompt
        }
      ],
      temperature: 0.7,
      max_tokens: 2000,
      response_format: { type: 'json_object' }
    }

    console.log('[DEEPSEEK] Using json_object mode (schema not supported by DeepSeek)')

    const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`
      },
      body: JSON.stringify(requestBody)
    })

    if (!response.ok) {
      throw new Error(`DeepSeek API error: ${response.status}`)
    }

    const data = await response.json()
    const content = data.choices[0]?.message?.content

    if (!content) {
      throw new Error('No response from DeepSeek')
    }

    return JSON.parse(content)
  } catch (error) {
    console.error('DeepSeek API error:', error)
    throw error
  }
}
