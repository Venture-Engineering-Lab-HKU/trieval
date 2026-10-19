'use client'

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { comparisonGroupAnalytics } from '@/lib/workspace/comparison/read'

type Data = ReturnType<typeof comparisonGroupAnalytics>

export function LeaderboardPlot({ data }: { data: Data['scoreBarData'] }) {
  return <ResponsiveContainer width="100%" height="100%">
                <BarChart accessibilityLayer={false} data={data} layout="vertical" margin={{ left: 20, right: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                  <XAxis type="number" domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis dataKey="name" type="category" width={170} tick={{ fontSize: 11, fontWeight: 800 }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }}
                    labelFormatter={(value, points) => {
                      const row = points?.[0]?.payload
                      return row ? `${row.rank ? `#${row.rank} ` : ''}${row.fullName} / ${row.passRate}` : String(value)
                    }}
                  />
                  <Bar dataKey="score" fill="var(--primary)" radius={[0, 12, 12, 0]} />
                </BarChart>
              </ResponsiveContainer>
}

export function StatusMixPlot({ data }: { data: Data['statusPieData'] }) {
  return <ResponsiveContainer width="100%" height="100%">
                  <PieChart accessibilityLayer={false}>
                    <Pie
                      data={data}
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={86}
                      dataKey="value"
                      nameKey="name"
                    >
                      {data.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }} />
                  </PieChart>
                </ResponsiveContainer>
}

export function DecisionMixPlot({ data }: { data: Data['decisionPieData'] }) {
  return <ResponsiveContainer width="100%" height="100%">
                  <PieChart accessibilityLayer={false}>
                    <Pie
                      data={data}
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={86}
                      dataKey="value"
                      nameKey="name"
                    >
                      {data.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }} />
                  </PieChart>
                </ResponsiveContainer>
}

export function ReviewerCoveragePlot({ data }: { data: Data['coverageBarData'] }) {
  return <ResponsiveContainer width="100%" height="100%">
                <BarChart accessibilityLayer={false} data={data} layout="vertical" margin={{ left: 20, right: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis dataKey="name" type="category" width={170} tick={{ fontSize: 11, fontWeight: 800 }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }}
                    labelFormatter={(value, points) => points?.[0]?.payload?.fullName || String(value)}
                  />
                  <Bar dataKey="evaluations" fill="var(--foreground)" radius={[0, 12, 12, 0]} />
                </BarChart>
              </ResponsiveContainer>
}

export function ScoreDistributionPlot({ data }: { data: Data['scoreDistributionData'] }) {
  return <ResponsiveContainer width="100%" height="100%">
              <BarChart accessibilityLayer={false} data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fontWeight: 800 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fontWeight: 800 }} />
                <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }} />
                <Bar dataKey="submissions" fill="var(--primary)" radius={[12, 12, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
}
