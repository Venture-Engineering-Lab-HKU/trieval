/* eslint-disable @typescript-eslint/no-explicit-any */
import OpenAI from 'openai'

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

type OpenAIOptions = {
  schemaName?: string
}

function supportsStructuredOutputs(model: string): boolean {
  const normalizedModel = model.toLowerCase()
  return (
    normalizedModel.startsWith('gpt-4o') ||
    normalizedModel.startsWith('gpt-4.1') ||
    normalizedModel.startsWith('gpt-4.5') ||
    normalizedModel.startsWith('gpt-5') ||
    normalizedModel.startsWith('o1') ||
    normalizedModel.startsWith('o3') ||
    normalizedModel.startsWith('o4')
  )
}

function isUnsupportedJsonSchemaError(error: any): boolean {
  const message = typeof error?.message === 'string' ? error.message : ''
  return (
    error?.status === 400 &&
    message.includes("Invalid parameter: 'response_format'") &&
    message.includes("'json_schema' is not supported with this model")
  )
}

function parseCompletionContent(completion: any): any {
  const content = completion?.choices?.[0]?.message?.content
  if (!content) {
    throw new Error('No response from OpenAI')
  }

  return JSON.parse(content)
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
): Promise<any> {
  const canUseStructuredOutputs = Boolean(schema && supportsStructuredOutputs(model))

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

  if (schema && canUseStructuredOutputs) {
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

  try {
    const completion = await openai.chat.completions.create(completionParams)
    return parseCompletionContent(completion)
  } catch (error) {
    if (canUseStructuredOutputs && isUnsupportedJsonSchemaError(error)) {
      console.warn(`[OPENAI] Model "${model}" rejected json_schema response format. Retrying with json_object.`)
      const fallbackCompletion = await openai.chat.completions.create({
        ...completionParams,
        response_format: { type: 'json_object' }
      })
      return parseCompletionContent(fallbackCompletion)
    }

    console.error('OpenAI API error:', error)
    throw error
  }
}
