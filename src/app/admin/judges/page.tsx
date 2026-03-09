'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { supabase } from '@/lib/supabase'
import type { Judge } from '@/lib/types'
import { sortJudgesById } from '@/lib/judge-utils'
import { useRequireRole } from '@/hooks/use-require-role'

export default function JudgesAdminPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const [judges, setJudges] = useState<Judge[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedJudge, setSelectedJudge] = useState<Judge | null>(null)
  const [editMode, setEditMode] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    if (!authorized) return
    fetchJudges()
  }, [authorized])

  const fetchJudges = async () => {
    try {
      const { data, error } = await supabase
        .from('judges')
        .select('*')
        .order('judge_id')

      if (error) throw error
      setJudges(sortJudgesById(data || []))
    } catch (error) {
      console.error('Error fetching judges:', error)
    } finally {
      setLoading(false)
    }
  }

  const updateJudge = async (judge: Judge) => {
    try {
      const { error } = await supabase
        .from('judges')
        .update(judge)
        .eq('judge_id', judge.judge_id)

      if (error) throw error

      await fetchJudges()
      setEditMode(false)
      setSelectedJudge(null)
    } catch (error) {
      console.error('Error updating judge:', error)
      alert('Failed to update judge')
    }
  }

  const filteredJudges = judges.filter(judge =>
    judge.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (judge.expertise && judge.expertise.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (judge.firm && judge.firm.toLowerCase().includes(searchTerm.toLowerCase()))
  )

  const getExpertiseColor = (expertise: string) => {
    const colors: Record<string, string> = {
      'Technology': 'bg-blue-100 text-blue-800',
      'Healthcare': 'bg-green-100 text-green-800',
      'Fintech': 'bg-purple-100 text-purple-800',
      'Consumer': 'bg-orange-100 text-orange-800',
      'Enterprise': 'bg-gray-100 text-gray-800',
      'Climate': 'bg-emerald-100 text-emerald-800',
      'AI/ML': 'bg-indigo-100 text-indigo-800'
    }
    return colors[expertise] || 'bg-gray-100 text-gray-800'
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <div className="container mx-auto py-8">Loading judges...</div>
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto py-8 max-w-7xl">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold" style={{ color: '#003135' }}>
              Judge Management
            </h1>
            <p className="text-gray-600 mt-2">Manage VC judge profiles and characteristics</p>
          </div>
          <div
            className="text-lg px-4 py-2 rounded-lg font-semibold"
            style={{ backgroundColor: '#AFDDE5', color: '#003135' }}
          >
            {judges.length} Total Judges
          </div>
        </div>

        {/* Search and Filters */}
        <Card className="mb-6 border-0 shadow-lg">
          <CardHeader className="bg-white border-b">
            <h3 className="font-semibold" style={{ color: '#003135' }}>
              Search & Filter Judges
            </h3>
          </CardHeader>
          <CardContent className="py-4">
            <div className="flex gap-4 items-center">
              <div className="flex-1">
                <Input
                  placeholder="Search judges by name, expertise, or firm..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full border-gray-300 focus:border-[#024950] focus:ring-[#024950]"
                />
              </div>
              <Button
                variant="outline"
                className="border-[#024950] text-[#024950] hover:bg-[#024950] hover:text-white"
              >
                Filter by Expertise
              </Button>
            </div>
          </CardContent>
        </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Judges List */}
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#003135' }}>
            All Judges ({filteredJudges.length})
          </h2>

          <div className="space-y-3">
            {filteredJudges.map((judge) => (
              <Card
                key={judge.judge_id}
                className={`cursor-pointer transition-all border-0 shadow-md ${
                  selectedJudge?.judge_id === judge.judge_id
                    ? 'ring-2 border-l-4'
                    : 'hover:shadow-lg'
                }`}
                style={{
                  backgroundColor: selectedJudge?.judge_id === judge.judge_id ? '#f8fafc' : 'white',
                  borderLeftColor: selectedJudge?.judge_id === judge.judge_id ? '#024950' : 'transparent',
                  borderColor: selectedJudge?.judge_id === judge.judge_id ? '#024950' : 'transparent'
                }}
                onClick={() => {
                  setSelectedJudge(judge)
                  setEditMode(false)
                }}
              >
                <CardContent className="py-4">
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-lg">{judge.name}</h3>
                        <Badge variant="outline" className="text-xs font-mono bg-gray-50">
                          {judge.judge_id}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {judge.title && (
                          <Badge variant="outline">{judge.title}</Badge>
                        )}
                        {judge.firm && (
                          <Badge variant="secondary">{judge.firm}</Badge>
                        )}
                        {judge.expertise && (
                          <Badge className={getExpertiseColor(judge.expertise)}>
                            {judge.expertise}
                          </Badge>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-4 mt-3 text-sm text-gray-600">
                        <div>
                          <span className="font-medium">Experience:</span> {judge.years_in_vc || 0} years
                        </div>
                        <div>
                          <span className="font-medium">Strictness:</span> {judge.traits?.strictness || 3}/5
                        </div>
                        <div>
                          <span className="font-medium">Risk Tolerance:</span> {judge.traits?.risk_tolerance || 3}/5
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm text-gray-500">
                        Workload: {judge.current_workload || 0}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        {/* Judge Details Panel */}
        <div className="lg:col-span-1">
          {selectedJudge ? (
            <Card className="sticky top-6">
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle>Judge Details</CardTitle>
                  <Button
                    variant={editMode ? "default" : "outline"}
                    size="sm"
                    onClick={() => setEditMode(!editMode)}
                  >
                    {editMode ? 'View' : 'Edit'}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {editMode ? (
                  <JudgeEditForm
                    judge={selectedJudge}
                    onSave={updateJudge}
                    onCancel={() => setEditMode(false)}
                  />
                ) : (
                  <JudgeDetailsView judge={selectedJudge} />
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="py-8 text-center">
                <p className="text-gray-600">Select a judge to view details</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
    </div>
  )
}

function JudgeDetailsView({ judge }: { judge: Judge }) {
  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Badge variant="outline" className="text-xs font-mono">
            {judge.judge_id}
          </Badge>
        </div>
        <h3 className="font-semibold text-lg">{judge.name}</h3>
        {judge.title && <p className="text-gray-600">{judge.title}</p>}
        {judge.firm && <p className="text-gray-600">{judge.firm}</p>}
      </div>

      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <Label className="font-medium">Experience</Label>
          <p>{judge.years_in_vc || 0} years</p>
        </div>
        <div>
          <Label className="font-medium">Age</Label>
          <p>{judge.age || 'N/A'}</p>
        </div>
        <div>
          <Label className="font-medium">Gender</Label>
          <p>{judge.gender || 'N/A'}</p>
        </div>
        <div>
          <Label className="font-medium">Education</Label>
          <p>{judge.education || 'N/A'}</p>
        </div>
      </div>

      <div>
        <Label className="font-medium">Expertise</Label>
        <p className="text-sm">{judge.expertise || 'General'}</p>
      </div>

      <div>
        <Label className="font-medium">Investment Strategy</Label>
        <p className="text-sm">{judge.investment_strategy || 'N/A'}</p>
      </div>

      <div>
        <Label className="font-medium">Personality</Label>
        <p className="text-sm">{judge.personality || 'N/A'}</p>
      </div>

      {judge.traits && (
        <div>
          <Label className="font-medium">Judge Traits</Label>
          <div className="grid grid-cols-2 gap-2 text-sm mt-2">
            <div>Strictness: {judge.traits.strictness}/5</div>
            <div>Risk Tolerance: {judge.traits.risk_tolerance}/5</div>
            <div>Experience Level: {judge.traits.experience_level}/5</div>
          </div>
          {judge.traits.industry_focus && judge.traits.industry_focus.length > 0 && (
            <div className="mt-2">
              <p className="text-sm font-medium">Industry Focus:</p>
              <div className="flex flex-wrap gap-1 mt-1">
                {judge.traits.industry_focus.map((industry, index) => (
                  <Badge key={index} variant="outline" className="text-xs">
                    {industry}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <Label className="font-medium">Current Workload</Label>
          <p>{judge.current_workload || 0}</p>
        </div>
        <div>
          <Label className="font-medium">Speed (min/deck)</Label>
          <p>{judge.speed_mean_min_per_deck || 'N/A'}</p>
        </div>
      </div>
    </div>
  )
}

function JudgeEditForm({
  judge,
  onSave,
  onCancel
}: {
  judge: Judge
  onSave: (judge: Judge) => void
  onCancel: () => void
}) {
  const [editedJudge, setEditedJudge] = useState<Judge>(judge)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave(editedJudge)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="name">Name *</Label>
        <Input
          id="name"
          value={editedJudge.name}
          onChange={(e) => setEditedJudge({ ...editedJudge, name: e.target.value })}
          required
        />
      </div>

      <div>
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          value={editedJudge.title || ''}
          onChange={(e) => setEditedJudge({ ...editedJudge, title: e.target.value })}
        />
      </div>

      <div>
        <Label htmlFor="firm">Firm</Label>
        <Input
          id="firm"
          value={editedJudge.firm || ''}
          onChange={(e) => setEditedJudge({ ...editedJudge, firm: e.target.value })}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="years_in_vc">Years in VC</Label>
          <Input
            id="years_in_vc"
            type="number"
            value={editedJudge.years_in_vc || ''}
            onChange={(e) => setEditedJudge({ ...editedJudge, years_in_vc: parseInt(e.target.value) || 0 })}
          />
        </div>
        <div>
          <Label htmlFor="age">Age</Label>
          <Input
            id="age"
            type="number"
            value={editedJudge.age || ''}
            onChange={(e) => setEditedJudge({ ...editedJudge, age: parseInt(e.target.value) || undefined })}
          />
        </div>
      </div>

      <div>
        <Label htmlFor="expertise">Expertise</Label>
        <Select
          value={editedJudge.expertise || ''}
          onValueChange={(value) => setEditedJudge({ ...editedJudge, expertise: value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select expertise" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Technology">Technology</SelectItem>
            <SelectItem value="Healthcare">Healthcare</SelectItem>
            <SelectItem value="Fintech">Fintech</SelectItem>
            <SelectItem value="Consumer">Consumer</SelectItem>
            <SelectItem value="Enterprise">Enterprise</SelectItem>
            <SelectItem value="Climate">Climate</SelectItem>
            <SelectItem value="AI/ML">AI/ML</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label htmlFor="personality">Personality</Label>
        <Input
          id="personality"
          value={editedJudge.personality || ''}
          onChange={(e) => setEditedJudge({ ...editedJudge, personality: e.target.value })}
        />
      </div>

      <div>
        <Label htmlFor="investment_strategy">Investment Strategy</Label>
        <Textarea
          id="investment_strategy"
          value={editedJudge.investment_strategy || ''}
          onChange={(e) => setEditedJudge({ ...editedJudge, investment_strategy: e.target.value })}
          rows={3}
        />
      </div>

      {editedJudge.traits && (
        <div>
          <Label>Judge Traits</Label>
          <div className="grid grid-cols-2 gap-4 mt-2">
            <div>
              <Label htmlFor="strictness">Strictness (1-5)</Label>
              <Input
                id="strictness"
                type="number"
                min="1"
                max="5"
                value={editedJudge.traits.strictness}
                onChange={(e) => setEditedJudge({
                  ...editedJudge,
                  traits: { ...editedJudge.traits, strictness: parseInt(e.target.value) || 3 }
                })}
              />
            </div>
            <div>
              <Label htmlFor="risk_tolerance">Risk Tolerance (1-5)</Label>
              <Input
                id="risk_tolerance"
                type="number"
                min="1"
                max="5"
                value={editedJudge.traits.risk_tolerance}
                onChange={(e) => setEditedJudge({
                  ...editedJudge,
                  traits: { ...editedJudge.traits, risk_tolerance: parseInt(e.target.value) || 3 }
                })}
              />
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-2 pt-4">
        <Button type="submit" className="flex-1">
          Save Changes
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
    
  )
}
