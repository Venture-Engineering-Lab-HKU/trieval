/* eslint-disable @typescript-eslint/no-explicit-any */
let groqClientPromise: Promise<any> | null = null

async function getGroqClient() {
  if (!groqClientPromise) {
    groqClientPromise = import('groq-sdk').then(({ default: Groq }) =>
      new Groq({
        apiKey: process.env.GROQ_API_KEY
      })
    )
  }

  return groqClientPromise
}

export async function evaluateWithGroq(
  prompt: string,
  model: string = 'llama-3.1-70b-versatile',
  schema?: any
): Promise<string> {
  try {
    const groq = await getGroqClient()
    console.log('[GROQ] using model:', model)
    
    const completionParams: any = {
      messages: [
        {
          role: 'system',
          content: 'You are an expert venture capital judge. Provide detailed, professional evaluations in valid JSON format. Ensure all responses are well-structured JSON objects.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      model: model,
      temperature: 0.3,
      max_tokens: 2048,
      top_p: 1,
      stream: false
    }

    // Use structured outputs if schema provided
    if (schema) {
      completionParams.response_format = {
        type: 'json_schema',
        json_schema: {
          name: 'pitch_deck_evaluation',
          strict: true,
          schema: schema
        }
      }
      console.log('[GROQ] Using structured output with schema')
    } else {
      completionParams.response_format = { type: 'json_object' }
    }

    const completion = await groq.chat.completions.create(completionParams)

    const content = completion.choices[0]?.message?.content
    if (!content) {
      throw new Error('No content received from Groq API')
    }

    // Try to parse JSON response
    try {
      return JSON.parse(content)
    } catch {
      console.error('Failed to parse Groq response as JSON:', content)

      // Attempt to extract JSON from response if it's wrapped in other text
      const jsonMatch = content.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0])
      }

      throw new Error('Invalid JSON response from Groq API')
    }

  } catch (error) {
    console.error('Groq API error:', error)
    throw error
  }
}

// Map of Groq model configurations
export const GROQ_MODELS = {
  'grok-beta': 'llama-3.1-70b-versatile', 
  'groq-llama-3.1-8b': 'llama-3.1-8b-instant',
  'groq-llama-3.1-70b': 'llama-3.1-70b-versatile',
  'groq-gemma': 'gemma-7b-it',
  // Use exact Groq model IDs for these keys
  'openai-gpt-oss-120b': 'openai/gpt-oss-120b',
  'openai-gpt-oss-20b': 'openai/gpt-oss-20b',
  'qwen-qwen3-32b': 'qwen/qwen3-32b',
  'moonshot-kimi-k2-instruct': 'moonshotai/kimi-k2-instruct-0905',
  'meta-llama-guard-4-12b': 'meta-llama/llama-guard-4-12b'
}

export function getGroqModel(provider: string): string {
  // Pass through if caller already provides an allowed Groq model id
  const allowedPrefixes = ['llama-', 'openai/', 'whisper', 'meta-llama', 'gemma']
  if (allowedPrefixes.some((p) => provider.startsWith(p))) return provider
  const model = GROQ_MODELS[provider as keyof typeof GROQ_MODELS] || 'llama-3.1-70b-versatile'
  console.log('[GROQ] Final model used:', model)
  return model
}
