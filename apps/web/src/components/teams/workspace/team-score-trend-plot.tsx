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
  const ticks = [0, scoreScaleMax / 2, scoreScaleMax]
  return <div className="h-[22rem] min-w-0 sm:h-[25rem]">
    <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 720, height: 400 }}>
      <BarChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="48%">
        <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.8} />
        <XAxis dataKey="date" interval="preserveStartEnd" minTickGap={18} axisLine={false} tickLine={false} tickMargin={10} tickFormatter={(value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} tick={{ fill: 'var(--muted-foreground)', fontSize: 10, fontWeight: 700 }} />
        <YAxis width={32} domain={[0, scoreScaleMax]} ticks={ticks} axisLine={false} tickLine={false} tickFormatter={(value: number) => Number.isInteger(value) ? String(value) : value.toFixed(1)} tick={{ fill: 'var(--muted-foreground)', fontSize: 10, fontWeight: 700 }} />
        <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.45 }} contentStyle={chartTooltipStyle} labelFormatter={(value) => new Date(`${String(value)}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })} formatter={(value) => [Number(value).toFixed(1), 'Mean score']} />
        <Bar dataKey="avgScore" name="Mean score" radius={[5, 5, 0, 0]} barSize={30}>
          {data.map((point, index) => <Cell key={point.date} fill={index === data.length - 1 ? 'var(--foreground)' : 'var(--chart-5)'} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  </div>
}
