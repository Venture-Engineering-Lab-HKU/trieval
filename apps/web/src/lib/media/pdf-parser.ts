/* eslint-disable @typescript-eslint/no-require-imports */
const pdf = require('pdf-parse')

export async function extractPDFText(pdfBuffer: Buffer): Promise<string> {
  try {
    const data = await pdf(pdfBuffer)
    return data.text
  } catch (error) {
    console.error('PDF parsing error:', error)
    throw new Error('Failed to extract text from PDF')
  }
}