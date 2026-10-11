'use client'

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AnalyticsSummary } from '@/lib/workspace/team-workspace/contracts'

const chartTooltipStyle = {
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius)',
  background: 'var(--card)',
  color: 'var(--card-foreground)',
  fontSize: 12,
  fontWeight: 700,
} as const

export function TeamScoreTrendPlot({ data, scoreScaleMax }: { data: AnalyticsSummary['scoreTrend']; scoreScaleMax: number }) {
  return <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                        <XAxis dataKey="date" interval="preserveStartEnd" minTickGap={18} tick={{ fontSize: 10, fontWeight: 600 }} />
                        <YAxis width={34} domain={[0, scoreScaleMax]} tick={{ fontSize: 10, fontWeight: 600 }} />
                        <Tooltip contentStyle={chartTooltipStyle} />
                        <Line
                          type="monotone"
                          dataKey="avgScore"
                          name="Mean score"
                          stroke="var(--foreground)"
                          strokeWidth={4}
                          dot={{ r: 4, fill: 'var(--primary)', stroke: 'var(--foreground)', strokeWidth: 2 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
}
