export class EvaluationAgentError extends Error {
  safeMessage: string
  statusCode: number

  constructor(message: string, safeMessage = 'Evaluation could not complete', statusCode = 500) {
    super(message)
    this.name = 'EvaluationAgentError'
    this.safeMessage = safeMessage
    this.statusCode = statusCode
  }
}

export function getSafeErrorMessage(error: unknown) {
  if (error instanceof EvaluationAgentError) return error.safeMessage
  if (error instanceof Error && error.message) return error.message
  return 'Evaluation could not complete'
}
