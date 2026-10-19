'use client'

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export function ReviewerScoresPlot({ data }: { data: Array<{ name: string; fullName: string; score: number }> }) {
  return <ResponsiveContainer width="100%" height="100%">
                    <BarChart accessibilityLayer={false} data={data} layout="vertical" margin={{ left: 10, right: 18 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                      <XAxis type="number" domain={[0, 10]} tick={{ fontSize: 11, fontWeight: 700 }} />
                      <YAxis dataKey="name" type="category" width={130} tick={{ fontSize: 11, fontWeight: 800 }} />
                      <Tooltip
                        contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }}
                        labelFormatter={(value, points) => points?.[0]?.payload?.fullName || String(value)}
                      />
                      <Bar dataKey="score" fill="var(--primary)" radius={[0, 12, 12, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
}

export function ReviewerDecisionsPlot({ data }: { data: Array<{ name: string; value: number; color: string }> }) {
  return <ResponsiveContainer width="100%" height="100%">
                        <PieChart accessibilityLayer={false}>
                          <Pie
                            data={data}
                            cx="50%"
                            cy="50%"
                            innerRadius={44}
                            outerRadius={66}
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
