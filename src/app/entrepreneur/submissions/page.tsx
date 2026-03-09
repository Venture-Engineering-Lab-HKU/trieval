'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'

type SubmissionRow = {
  deck_id: string
  version: 'before' | 'after'
  status: string
  file_url?: string
  requested_evaluation_mode: 'ai' | 'human' | 'hybrid'
  requested_at?: string
  created_at: string
  teams: { team_name: string } | { team_name: string }[]
}

function teamName(teams: SubmissionRow['teams']): string {
  if (Array.isArray(teams)) return teams[0]?.team_name || 'Unknown Team'
  return teams?.team_name || 'Unknown Team'
}

export default function EntrepreneurSubmissionsPage() {
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const [rows, setRows] = useState<SubmissionRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!authorized) return

    const load = async () => {
      try {
        const response = await authFetch('/api/entrepreneur/decks')
        if (!response.ok) throw new Error('Failed to load submissions')
        const payload = await response.json()
        setRows(payload.data || [])
      } catch {
        setRows([])
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [authorized])

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading submissions...</div>
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto max-w-6xl py-8">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>My Submissions</CardTitle>
              <CardDescription>Track all decks you requested for evaluation.</CardDescription>
            </div>
            <Link href="/entrepreneur/new-request">
              <Button className="text-white" style={{ backgroundColor: '#024950' }}>
                New Request
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {rows.length === 0 ? (
              <div className="p-6 text-sm text-gray-600">No submissions yet.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Team</TableHead>
                    <TableHead>Version</TableHead>
                    <TableHead>Requested Mode</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.deck_id}>
                      <TableCell className="font-medium">{teamName(row.teams)}</TableCell>
                      <TableCell><Badge variant="outline">{row.version}</Badge></TableCell>
                      <TableCell><Badge variant="secondary">{row.requested_evaluation_mode}</Badge></TableCell>
                      <TableCell><Badge variant="outline">{row.status}</Badge></TableCell>
                      <TableCell>{new Date(row.created_at).toLocaleDateString()}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {row.file_url && (
                            <Button asChild size="sm" variant="outline">
                              <a href={row.file_url} target="_blank" rel="noreferrer">Deck</a>
                            </Button>
                          )}
                          <Link href={`/entrepreneur/submissions/${row.deck_id}`}>
                            <Button size="sm" variant="outline">Results</Button>
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
