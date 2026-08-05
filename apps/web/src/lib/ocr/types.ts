export type ModalOcrPage = {
  page_number: number
  ocr_markdown: string
  raw_output?: Record<string, unknown>
  confidence?: number | null
  image_metadata?: Record<string, unknown>
}

export type ModalOcrResponse = {
  provider: string
  model: string
  deck_id: string
  page_count: number
  combined_markdown: string
  pages: ModalOcrPage[]
}
