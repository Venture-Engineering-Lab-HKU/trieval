export class ToolNotFoundError extends Error {
  constructor(name: string) {
    super(`Tool not found: ${name}`)
    this.name = 'ToolNotFoundError'
  }
}

export class ToolValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ToolValidationError'
  }
}
