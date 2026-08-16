/* eslint-disable @typescript-eslint/no-explicit-any */
let openaiClientPromise: Promise<any> | null = null

async function getOpenAIClient() {
  if (!openaiClientPromise) {
    openaiClientPromise = import('openai').then(({ default: OpenAI }) =>
      new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
      })
    )
  }

  return openaiClientPromise
}

type OpenAIOptions = {
  schemaName?: string
  reasoningEffort?: 'low' | 'medium' | 'high'
}

function supportsJsonResponseFormat(model: string): boolean {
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

function supportsStructuredOutputs(model: string): boolean {
  return supportsJsonResponseFormat(model)
}

function isUnsupportedJsonSchemaError(error: any): boolean {
  const message = typeof error?.message === 'string' ? error.message : ''
  return (
    error?.status === 400 &&
    message.includes("Invalid parameter: 'response_format'") &&
    message.includes("'json_schema' is not supported with this model")
  )
}

function isUnsupportedResponseFormatError(error: any): boolean {
  const message = typeof error?.message === 'string' ? error.message : ''
  return (
    error?.status === 400 &&
    message.includes("Invalid parameter: 'response_format'") &&
    message.includes('is not supported with this model')
  )
}

function parseJsonFromContent(content: string): any {
  try {
    return JSON.parse(content)
  } catch {
    // Continue to fallback extraction paths.
  }

  const fencedJsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  if (fencedJsonMatch?.[1]) {
    try {
      return JSON.parse(fencedJsonMatch[1])
    } catch {
      // Continue to object extraction.
    }
  }

  const objectMatch = content.match(/\{[\s\S]*\}/)
  if (objectMatch) {
    return JSON.parse(objectMatch[0])
  }

  throw new Error('Invalid JSON response from OpenAI')
}

function parseCompletionContent(completion: any): any {
  const content = completion?.choices?.[0]?.message?.content
  if (!content) {
    throw new Error('No response from OpenAI')
  }

  if (typeof content === 'string') {
    return parseJsonFromContent(content)
  }

  if (Array.isArray(content)) {
    const text = content
      .map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim()

    if (!text) {
      throw new Error('No text response from OpenAI')
    }

    return parseJsonFromContent(text)
  }

  throw new Error('Unsupported OpenAI response content format')
}

function stripResponseFormat(params: any): any {
  const nextParams = { ...params }
  delete nextParams.response_format
  return nextParams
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

function getMaxCompletionTokens(model: string): number {
  const normalizedModel = model.toLowerCase()
  if (normalizedModel === 'gpt-4' || normalizedModel.startsWith('gpt-3.5')) {
    return 1200
  }
  return 2000
}

export async function evaluateWithOpenAI(
  prompt: string,
  model: string = 'gpt-4',
  schema?: any,
  options: OpenAIOptions = {}
): Promise<any> {
  const openai = await getOpenAIClient()
  const canUseStructuredOutputs = Boolean(schema && supportsStructuredOutputs(model))
  const canUseJsonResponseFormat = supportsJsonResponseFormat(model)
  const isReasoningModel = /^gpt-5|^o[134]/i.test(model)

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
    ...(isReasoningModel ? {
      max_completion_tokens: getMaxCompletionTokens(model),
      reasoning_effort: options.reasoningEffort || 'low',
    } : {
      temperature: 0.7,
      max_tokens: getMaxCompletionTokens(model),
    }),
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
  } else if (canUseJsonResponseFormat) {
    completionParams.response_format = { type: 'json_object' }
  } else {
    console.log(`[OPENAI] Model "${model}" does not support response_format. Falling back to prompt-only JSON output.`)
  }

  try {
    const completion = await openai.chat.completions.create(completionParams)
    return parseCompletionContent(completion)
  } catch (error) {
    if (canUseStructuredOutputs && isUnsupportedJsonSchemaError(error)) {
      console.warn(`[OPENAI] Model "${model}" rejected json_schema response format. Retrying with json_object.`)
      try {
        const fallbackCompletion = await openai.chat.completions.create({
          ...completionParams,
          response_format: { type: 'json_object' }
        })
        return parseCompletionContent(fallbackCompletion)
      } catch (jsonObjectError) {
        if (!isUnsupportedResponseFormatError(jsonObjectError)) {
          console.error('OpenAI API error:', jsonObjectError)
          throw jsonObjectError
        }

        console.warn(`[OPENAI] Model "${model}" rejected json_object response format. Retrying without response_format.`)
        const noFormatCompletion = await openai.chat.completions.create(
          stripResponseFormat(completionParams)
        )
        return parseCompletionContent(noFormatCompletion)
      }
    }

    if (canUseJsonResponseFormat && isUnsupportedResponseFormatError(error)) {
      console.warn(`[OPENAI] Model "${model}" rejected response_format. Retrying without response_format.`)
      const noFormatCompletion = await openai.chat.completions.create(
        stripResponseFormat(completionParams)
      )
      return parseCompletionContent(noFormatCompletion)
    }

    console.error('OpenAI API error:', error)
    throw error
  }
}
