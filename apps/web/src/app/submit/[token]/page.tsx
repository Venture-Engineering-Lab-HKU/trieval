'use client'

import { Suspense, use } from 'react'
import { useSearchParams } from 'next/navigation'
import { FounderSubmitForm } from '@/components/competition/founder-submit-form'

// Public founder page behind a team's submit link (no account needed).
function WithEntry({ token }: { token: string }) {
  const entry = useSearchParams().get('entry')
  return <FounderSubmitForm token={token} editToken={entry} />
}

export default function FounderSubmitPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <Suspense fallback={null}><WithEntry token={token} /></Suspense>
}
