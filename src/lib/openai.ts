/* eslint-disable @typescript-eslint/no-explicit-any */
import OpenAI from 'openai'

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

type OpenAIOptions = {
  schemaName?: string
}

function sanitizeSchema(schema: any): any {
  if (!schema || typeof schema !== 'object') {
    return schema
  }

  const cloned = Array.isArray(schema)
    ? schema.map(item => sanitizeSchema(item))
    : { ...schema }

  if (cloned.type === 'object') {
    if (cloned.additionalProperties === undefined) {
      cloned.additionalProperties = false
    }
    if (cloned.properties) {
      Object.keys(cloned.properties).forEach(key => {
        cloned.properties[key] = sanitizeSchema(cloned.properties[key])
      })
    }
  }

  if (cloned.type === 'array' && cloned.items) {
    cloned.items = sanitizeSchema(cloned.items)
  }

  return cloned
}

export async function evaluateWithOpenAI(
  prompt: string,
  model: string = 'gpt-4',
  schema?: any,
  options: OpenAIOptions = {}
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
      const schemaName = options.schemaName || 'pitch_deck_evaluation'
      completionParams.response_format = {
        type: 'json_schema',
        json_schema: {
          name: schemaName,
          strict: true,
          schema: sanitizeSchema(schema)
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
