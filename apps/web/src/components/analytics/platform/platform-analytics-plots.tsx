'use client'

import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { analyticsTooltipStyle } from '../analytics-shell'
import type { PlatformAnalyticsData } from '@/lib/workspace/analytics/platform-analytics-contracts'

const tick = { fontSize: 11, fill: 'var(--muted-foreground)' }

export function ScoreTrendPlot({ data, scoreMax }: { data: PlatformAnalyticsData['scoreTrend']; scoreMax?: number | null }) {
  return <ResponsiveContainer width="100%" height="100%" minWidth={0}><LineChart accessibilityLayer={false} data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="date" tick={tick} /><YAxis domain={[0, scoreMax ?? 'auto']} tick={tick} width={36} />
            <Tooltip contentStyle={analyticsTooltipStyle} /><Line type="monotone" dataKey="avgScore" name="Avg score" stroke="var(--foreground)" strokeWidth={4} dot={{ r: 5, fill: 'var(--primary)', stroke: 'var(--foreground)', strokeWidth: 2 }} />
          </LineChart></ResponsiveContainer>
}

export function CriteriaPlot({ data, scoreMax }: { data: PlatformAnalyticsData['criteriaPerformance']; scoreMax?: number | null }) {
  return <ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart accessibilityLayer={false} data={data} layout="vertical">
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis type="number" domain={[0, scoreMax ?? 'auto']} tick={tick} /><YAxis dataKey="criterion" type="category" width={110} tick={tick} />
            <Tooltip contentStyle={analyticsTooltipStyle} /><Bar dataKey="average" name="Avg score" fill="var(--primary)" radius={[0, 8, 8, 0]} />
          </BarChart></ResponsiveContainer>
}

export function JudgeUtilizationPlot({ data }: { data: PlatformAnalyticsData['judgeUtilization'] }) {
  return <ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart accessibilityLayer={false} data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="name" angle={-35} textAnchor="end" height={70} interval={0} tick={tick} /><YAxis tick={tick} width={36} />
            <Tooltip contentStyle={analyticsTooltipStyle} /><Bar dataKey="evaluations" name="Evaluations" radius={8}>{data.map((entry, index) => <Cell key={index} fill={entry.isCustom ? 'var(--foreground)' : 'var(--primary)'} />)}</Bar>
          </BarChart></ResponsiveContainer>
}

export function DecisionPlot({ data }: { data: PlatformAnalyticsData['decisionBreakdown'] }) {
  return <ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart accessibilityLayer={false} data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="label" tick={tick} /><YAxis tick={tick} width={36} /><Tooltip contentStyle={analyticsTooltipStyle} />
            <Bar dataKey="count" name="Reports" radius={8}>{data.map((entry, index) => <Cell key={index} fill={entry.color} />)}</Bar>
          </BarChart></ResponsiveContainer>
}

export function JobModePlot({ data }: { data: PlatformAnalyticsData['jobModes'] }) {
  return <ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart accessibilityLayer={false} data={data} layout="vertical">
      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis type="number" tick={tick} /><YAxis dataKey="mode" type="category" width={100} tick={tick} />
      <Tooltip contentStyle={analyticsTooltipStyle} /><Bar dataKey="count" name="Jobs" fill="var(--primary)" radius={[0, 8, 8, 0]} />
    </BarChart></ResponsiveContainer>
}
