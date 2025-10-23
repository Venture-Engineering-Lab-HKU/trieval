/* eslint-disable @typescript-eslint/no-explicit-any */
import OpenAI from 'openai'

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

export async function evaluateWithOpenAI(
  prompt: string,
  model: string = "gpt-4",
  schema?: any
): Promise<string> {
  try {
    const completionParams: any = {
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
      max_tokens: 1000
    }

    // Use structured outputs if schema provided (GPT-4 and newer)
    if (schema && (model.includes('gpt-4') || model.includes('gpt-3.5'))) {
      completionParams.response_format = {
        type: 'json_schema',
        json_schema: {
          name: 'pitch_deck_evaluation',
          strict: true,
          schema: schema
        }
      }
      console.log('[OPENAI] Using structured output with schema')
    } else {
      completionParams.response_format = { type: 'json_object' }
    }

    const completion = await openai.chat.completions.create(completionParams)

    const content = completion.choices[0]?.message?.content
    if (!content) {
      throw new Error('No response from OpenAI')
    }

    return JSON.parse(content)
  } catch (error) {
    console.error('OpenAI API error:', error)
    throw error
  }
}