'use client'

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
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
                      <BarChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                        <CartesianGrid vertical={false} stroke="var(--border)" />
                        <XAxis dataKey="date" interval={0} minTickGap={8} tickFormatter={(value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} tick={{ fontSize: 10, fontWeight: 600 }} />
                        <YAxis width={34} domain={[0, scoreScaleMax]} tick={{ fontSize: 10, fontWeight: 600 }} />
                        <Tooltip contentStyle={chartTooltipStyle} />
                        <Bar
                          dataKey="avgScore"
                          name="Mean score"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={36}
                        >
                          {data.map((point, index) => <Cell key={point.date} fill={index === data.length - 1 ? 'var(--foreground)' : 'var(--input)'} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
}
