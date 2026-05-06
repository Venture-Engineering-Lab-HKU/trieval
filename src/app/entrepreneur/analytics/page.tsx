'use client'

import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import Link from 'next/link'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ArrowUpRight, BarChart3, CheckCircle2, FileText, LineChart as LineChartIcon, Target, UsersRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageLoader } from '@/components/page-loader'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'

type AnalyticsPayload = {
  summary: {
    submissions: number
    versions: number
    reports: number
    averageScore: number | null
    passRate: number | null
    bestVersion: {
      submission: string
      version: string
      score: number
    } | null
  }
  versionTrend: Array<{
    deck_id: string
    team_id: string
    submission: string
    version: string
    score: number | null
    decision: string | null
    created_at: string
  }>
  criteria: Array<{
    criterion: string
    label: string
    average: number
  }>
  reviewerAgreement: Array<{
    reviewer_id: string
    name: string
    evaluations: number
    averageScore: number
    passRate: number
  }>
  recentReports: Array<{
    report_id: string
    submission_id: string
    deck_id: string
    submission: string
    version: string
    score: number
    passRate: number
    decision: string
    created_at: string
  }>
  submissions: Array<{
    submission_id: string
    title: string
    versions: number
    reports: number
    averageScore: number | null
    bestScore: number | null
  }>
}

function formatScore(value: number | null | undefined) {
  return value === null || value === undefined ? '-' : value.toFixed(1)
}

export default function EntrepreneurAnalyticsPage() {
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const [loading, setLoading] = useState(true)
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null)

  useEffect(() => {
    if (!authorized) return

    const load = async () => {
      setLoading(true)
      try {
        const response = await authFetch('/api/entrepreneur/analytics')
        if (!response.ok) throw new Error('Failed to load analytics')
        setAnalytics(await response.json())
      } catch {
        setAnalytics(null)
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [authorized])

  const trend = useMemo(() => {
    return (analytics?.versionTrend || []).map((item, index) => ({
      ...item,
      label: `${index + 1}. ${item.version}`,
      score: item.score || 0,
    }))
  }, [analytics])

  if (checking || loading) return <PageLoader label="Loading analytics" />
  if (!authorized) return null

  if (!analytics) {
    return (
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c]">
        <Card className="mx-auto max-w-3xl rounded-[28px]">
          <CardContent className="p-8">
            <h1 className="text-3xl font-black">Analytics unavailable</h1>
            <p className="mt-2 text-sm font-semibold text-[#454745]">Could not load evaluation analytics right now.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const hasReports = analytics.summary.reports > 0

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1760px] space-y-5">
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h1 className="text-5xl font-black leading-none tracking-normal">Evaluation analytics</h1>
              <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
                Track submission health, version progress, reviewer agreement, and criteria signals from your evaluation reports.
              </p>
            </div>
            <Link href="/entrepreneur/submissions">
              <Button>
                Open submissions
                <ArrowUpRight className="size-4" />
              </Button>
            </Link>
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            <MetricCard label="Average score" value={formatScore(analytics.summary.averageScore)} icon={<Target className="size-4" />} />
            <MetricCard label="Pass rate" value={analytics.summary.passRate === null ? '-' : `${analytics.summary.passRate}%`} icon={<CheckCircle2 className="size-4" />} />
            <MetricCard label="Assessments" value={String(analytics.summary.reports)} icon={<FileText className="size-4" />} />
            <MetricCard label="Submissions" value={String(analytics.summary.submissions)} icon={<BarChart3 className="size-4" />} />
            <MetricCard label="Versions" value={String(analytics.summary.versions)} icon={<LineChartIcon className="size-4" />} />
            <MetricCard label="Best version" value={analytics.summary.bestVersion ? analytics.summary.bestVersion.version : '-'} detail={analytics.summary.bestVersion ? formatScore(analytics.summary.bestVersion.score) : undefined} icon={<ArrowUpRight className="size-4" />} />
          </div>
        </section>

        {!hasReports ? (
          <Card className="rounded-[28px] bg-white">
            <CardContent className="p-8">
              <h2 className="text-2xl font-black">No reports yet</h2>
              <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                Run an evaluation from a submission page. Once reports are ready, this page will show trends, criteria strengths, and reviewer agreement.
              </p>
              <Link href="/entrepreneur/submissions" className="mt-5 inline-flex">
                <Button>Open submissions</Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(420px,0.8fr)]">
              <ChartPanel title="Version progress" subtitle="Latest score by evaluated version.">
                <ResponsiveContainer width="100%" height={320}>
                  <LineChart data={trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fontWeight: 700 }} interval={0} angle={-8} height={70} />
                    <YAxis domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                    <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }} />
                    <Line type="monotone" dataKey="score" stroke="#0e0f0c" strokeWidth={4} dot={{ r: 6, fill: '#9fe870', stroke: '#0e0f0c', strokeWidth: 2 }} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel title="Criteria signals" subtitle="Average scores across all reports.">
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart data={analytics.criteria.slice(0, 8)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                    <XAxis type="number" domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                    <YAxis dataKey="label" type="category" width={160} tick={{ fontSize: 11, fontWeight: 800 }} />
                    <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }} />
                    <Bar dataKey="average" fill="#9fe870" radius={[0, 12, 12, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartPanel>
            </div>

            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
                <div className="flex items-center gap-2">
                  <UsersRound className="size-5 text-[#454745]" />
                  <h2 className="text-2xl font-black">Reviewer agreement</h2>
                </div>
                <div className="mt-5 grid gap-3">
                  {analytics.reviewerAgreement.slice(0, 8).map((reviewer) => (
                    <div key={reviewer.reviewer_id} className="grid gap-3 rounded-[22px] bg-[#fbfcf8] p-4 md:grid-cols-[minmax(0,1fr)_100px_110px] md:items-center">
                      <div className="min-w-0">
                        <div className="truncate font-black">{reviewer.name}</div>
                        <div className="mt-1 text-xs font-bold text-[#454745]">{reviewer.evaluations} evaluations</div>
                      </div>
                      <div>
                        <div className="text-xs font-black uppercase text-[#454745]">Average</div>
                        <div className="text-xl font-black">{formatScore(reviewer.averageScore)}</div>
                      </div>
                      <div>
                        <div className="text-xs font-black uppercase text-[#454745]">Pass rate</div>
                        <div className="text-xl font-black">{reviewer.passRate}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
                <h2 className="text-2xl font-black">Recent reports</h2>
                <div className="mt-5 grid gap-3">
                  {analytics.recentReports.map((report) => (
                    <Link key={report.report_id} href={`/entrepreneur/submissions/${report.submission_id}`} className="block">
                      <div className="grid gap-3 rounded-[22px] bg-[#fbfcf8] p-4 transition hover:bg-[#f2fde8] md:grid-cols-[minmax(0,1fr)_90px_auto] md:items-center">
                        <div className="min-w-0">
                          <div className="truncate font-black">{report.submission}</div>
                          <div className="mt-1 text-xs font-bold text-[#454745]">{report.version}</div>
                        </div>
                        <div className="text-2xl font-black">{formatScore(report.score)}</div>
                        <Badge className={report.decision === 'recommended' ? 'bg-[#e2f6d5] text-[#163300]' : 'bg-[#0e0f0c] text-white'}>
                          {report.decision === 'recommended' ? 'Recommended' : 'Review'}
                        </Badge>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            </div>

            <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
              <h2 className="text-2xl font-black">Submission health</h2>
              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[760px] border-separate border-spacing-y-2">
                  <thead>
                    <tr className="text-left text-xs font-black uppercase text-[#454745]">
                      <th className="px-4 py-2">Submission</th>
                      <th className="px-4 py-2">Versions</th>
                      <th className="px-4 py-2">Reports</th>
                      <th className="px-4 py-2">Average</th>
                      <th className="px-4 py-2">Best</th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.submissions.map((submission) => (
                      <tr key={submission.submission_id} className="bg-[#fbfcf8] text-sm font-bold">
                        <td className="rounded-l-[18px] px-4 py-4 font-black">{submission.title}</td>
                        <td className="px-4 py-4">{submission.versions}</td>
                        <td className="px-4 py-4">{submission.reports}</td>
                        <td className="px-4 py-4">{formatScore(submission.averageScore)}</td>
                        <td className="px-4 py-4">{formatScore(submission.bestScore)}</td>
                        <td className="rounded-r-[18px] px-4 py-4 text-right">
                          <Link href={`/entrepreneur/submissions/${submission.submission_id}`}>
                            <Button variant="outline" size="sm">Open</Button>
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  )
}

function MetricCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string
  value: string
  detail?: string
  icon: ReactNode
}) {
  return (
    <div className="rounded-[20px] bg-[#fbfcf8] p-4">
      <div className="flex items-center justify-between gap-3 text-[#454745]">
        <div className="text-xs font-black uppercase">{label}</div>
        {icon}
      </div>
      <div className="mt-2 truncate text-3xl font-black leading-none">{value}</div>
      {detail ? <div className="mt-1 text-xs font-bold text-[#454745]">{detail}</div> : null}
    </div>
  )
}

function ChartPanel({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
      <h2 className="text-2xl font-black">{title}</h2>
      <p className="mt-1 text-sm font-semibold text-[#454745]">{subtitle}</p>
      <div className="mt-5">{children}</div>
    </section>
  )
}
