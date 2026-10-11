'use client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { useGeminiLab } from '@/lib/evaluation/labs/client/use-gemini-lab'
import { GeminiLabScreen } from '@/components/admin/labs/gemini-lab-screen'

export default function GeminiPdfLabPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const state = useGeminiLab()
  if (checking) return <PageLoader label="Opening Gemini PDF lab" />
  if (!authorized) return null
  return <GeminiLabScreen {...state} />
}
