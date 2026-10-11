'use client'

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { analyticsTooltipStyle } from '@/components/analytics/analytics-shell'
import { RESEARCH_STATUS_COLORS, researchStatusLabel } from './research-presentation'
import type { ResearchStatus } from '@/lib/research/types'

type EraRow = { era: string } & Record<ResearchStatus, number>

export function ResearchEraPlot({ data }: { data: EraRow[] }) {
  return <ResponsiveContainer width="100%" height="100%">
              <BarChart accessibilityLayer={false} data={data} layout="vertical" margin={{ top: 8, right: 18, bottom: 8, left: 24 }}>
                <CartesianGrid stroke="var(--border)" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fontWeight: 700 }} />
                <YAxis type="category" dataKey="era" width={138} tick={{ fontSize: 11, fontWeight: 800 }} />
                <Tooltip
                  contentStyle={analyticsTooltipStyle}
                  formatter={(value, name) => [Number(value), researchStatusLabel(String(name) as ResearchStatus)]}
                />
                <Legend formatter={(value) => researchStatusLabel(value as ResearchStatus)} wrapperStyle={{ fontSize: 11, fontWeight: 800 }} />
                {(['complete', 'complete_with_caveats', 'partial', 'planned', 'blocked', 'invalidated'] as ResearchStatus[]).map((status) => (
                  <Bar key={status} dataKey={status} stackId="status" fill={RESEARCH_STATUS_COLORS[status]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
}
