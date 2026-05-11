'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'
import { RubricTestRunner } from '@/components/rubric-test-runner'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

export default function TeamAdminTestPdfPage() {
  const [cohortId, setCohortId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    void discoverCohort()
  }, [])

  const discoverCohort = async () => {
    setLoading(true)
    try {
      const res = await authFetch('/api/cohorts')
      if (!res.ok) throw new Error('Failed to load team')
      const { cohorts } = await res.json()
      if (cohorts && cohorts.length > 0) {
        setCohortId(cohorts[0].cohort_id as string)
      }
    } catch (err) {
      console.error(err)
      toast.error('Failed to load team info')
    } finally {
      setLoading(false)
    }
  }

  if (loading) return <PageLoader label="Loading PDF tester" />

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[900px] space-y-5">

        {/* Header */}
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex items-center gap-3 mb-4">
            <Link href="/team-admin/settings">
              <Button variant="ghost" size="sm" className="rounded-full h-9 px-4 font-semibold text-[#454745]">
                <ArrowLeft className="size-4 mr-1.5" />
                Back to settings
              </Button>
            </Link>
          </div>
          <h1 className="text-4xl font-black leading-none tracking-normal">PDF test runner</h1>
          <p className="mt-3 max-w-xl text-sm font-semibold leading-6 text-[#454745]">
            Upload a pitch deck PDF and run a dry-run evaluation using your cohort&apos;s current settings.
            Results are ephemeral — nothing is saved to the database.
          </p>
        </section>

        {/* Content */}
        <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          {!cohortId ? (
            <div className="py-10 text-center">
              <p className="font-black text-xl">No team assigned</p>
              <p className="mt-2 text-sm font-semibold text-[#454745]">
                Ask a super admin to assign you to a cohort first.
              </p>
            </div>
          ) : (
            <RubricTestRunner cohortId={cohortId} />
          )}
        </section>

      </main>
    </div>
  )
}
