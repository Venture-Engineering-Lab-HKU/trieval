import { OPIK_OBSERVABILITY_CONFIG } from '@/lib/observability/config'

type RedactionOptions = {
  captureContent?: boolean
  maxStringLength?: number
  maxArrayItems?: number
  maxObjectKeys?: number
}

const SECRET_KEY_PATTERN = /api[_-]?key|authorization|cookie|jwt|password|private[_-]?key|refresh[_-]?token|secret|session|token/i
const LARGE_CONTENT_KEY_PATTERN = /body|content|deck|evidence|file|message|pdf|prompt|raw|response|text|transcript|upload/i

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function truncateText(value: string, maxLength: number) {
  if (value.length <= maxLength) return value
  return `${value.slice(0, maxLength)}...`
}

function redactString(value: string, key: string | undefined, options: Required<RedactionOptions>) {
  if (!options.captureContent && key && LARGE_CONTENT_KEY_PATTERN.test(key)) {
    return {
      preview: truncateText(value, Math.min(options.maxStringLength, 700)),
      length: value.length,
      truncated: value.length > Math.min(options.maxStringLength, 700),
    }
  }

  return truncateText(value, options.maxStringLength)
}

function redactValue(
  value: unknown,
  key: string | undefined,
  options: Required<RedactionOptions>,
  seen: WeakSet<object>,
  depth: number
): unknown {
  if (key && SECRET_KEY_PATTERN.test(key)) return '[redacted]'
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return redactString(value, key, options)
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'bigint') return value.toString()
  if (value instanceof Date) return value.toISOString()
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
    const byteLength = value instanceof Uint8Array ? value.byteLength : value.byteLength
    return { byteLength, redacted: 'binary' }
  }
  if (typeof value === 'function' || typeof value === 'symbol') return String(value)
  if (typeof value !== 'object') return String(value)

  if (seen.has(value)) return '[circular]'
  seen.add(value)

  if (depth >= 6) return '[max-depth]'

  if (Array.isArray(value)) {
    const items = value
      .slice(0, options.maxArrayItems)
      .map((item) => redactValue(item, key, options, seen, depth + 1))
    if (value.length > options.maxArrayItems) {
      items.push({ truncated_items: value.length - options.maxArrayItems })
    }
    return items
  }

  if (!isPlainObject(value)) {
    return String(value)
  }

  const entries = Object.entries(value).slice(0, options.maxObjectKeys)
  const output: Record<string, unknown> = {}
  for (const [entryKey, entryValue] of entries) {
    output[entryKey] = redactValue(entryValue, entryKey, options, seen, depth + 1)
  }
  const keyCount = Object.keys(value).length
  if (keyCount > options.maxObjectKeys) {
    output.truncated_keys = keyCount - options.maxObjectKeys
  }
  return output
}

export function redactForTrace(value: unknown, options: RedactionOptions = {}): unknown {
  const resolved: Required<RedactionOptions> = {
    captureContent: options.captureContent ?? OPIK_OBSERVABILITY_CONFIG.captureTraceContent,
    maxStringLength: options.maxStringLength ?? OPIK_OBSERVABILITY_CONFIG.redaction.maxStringLength,
    maxArrayItems: options.maxArrayItems ?? OPIK_OBSERVABILITY_CONFIG.redaction.maxArrayItems,
    maxObjectKeys: options.maxObjectKeys ?? OPIK_OBSERVABILITY_CONFIG.redaction.maxObjectKeys,
  }

  return redactValue(value, undefined, resolved, new WeakSet<object>(), 0)
}

export function errorToTraceInfo(error: unknown) {
  const exception = error instanceof Error ? error : new Error(String(error))
  return {
    exceptionType: exception.name || 'Error',
    message: exception.message,
    traceback: exception.stack || exception.message,
  }
}

export function traceTextSummary(value: string | null | undefined, maxLength = 300) {
  const text = value?.trim()
  if (!text) return ''
  return truncateText(text.replace(/\s+/g, ' '), maxLength)
}
