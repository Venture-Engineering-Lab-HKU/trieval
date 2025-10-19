/* eslint-disable @typescript-eslint/no-explicit-any */
import Groq from 'groq-sdk'

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
})

export async function evaluateWithGroq(prompt: string, model: string = 'mixtral-8x7b-32768'): Promise<string> {
  try {
    const completion = await groq.chat.completions.create({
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
    })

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
  'grok-beta': 'mixtral-8x7b-32768', // Using Mixtral as proxy for Grok
  'groq-llama-3.1-8b': 'llama-3.1-8b-instant',
  'groq-llama-3.1-70b': 'llama-3.1-70b-versatile',
  'groq-mixtral': 'mixtral-8x7b-32768',
  'groq-gemma': 'gemma-7b-it'
}

export function getGroqModel(provider: string): string {
  return GROQ_MODELS[provider as keyof typeof GROQ_MODELS] || 'mixtral-8x7b-32768'
}