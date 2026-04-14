'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { MetricCard } from '@/components/metric-card'
import { WeightValidator } from '@/components/weight-validator'
import { PromptEditor } from '@/components/prompt-editor'
import { LLMProviderSelector } from '@/components/llm-provider-selector'
import { RubricGroupSelector } from '@/components/rubric-group-selector'
import { EvaluationMetric, LLMProvider, RubricGroup } from '@/lib/types'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { Plus, Save, RotateCcw, Loader2 } from 'lucide-react'
import { authFetch } from '@/lib/api-client'
import { useRequireRole } from '@/hooks/use-require-role'

export default function EvaluationSettingsPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const [activeTab, setActiveTab] = useState<'rubric' | 'model' | 'prompts'>('rubric')
  const [metrics, setMetrics] = useState<EvaluationMetric[]>([])
  const [promptTemplate, setPromptTemplate] = useState('')
  const [visualPromptTemplate, setVisualPromptTemplate] = useState('')
  const [defaultLlmProvider, setDefaultLlmProvider] = useState<LLMProvider>('openai-gpt4')
  const [guidancePrompt, setGuidancePrompt] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)
  const [rubricGroups, setRubricGroups] = useState<RubricGroup[]>([])
  const [activeRubricGroupId, setActiveRubricGroupId] = useState<string | null>(null)

  // Load settings on mount
  useEffect(() => {
    if (!authorized) return
    loadSettings()
  }, [authorized])

  const loadSettings = async () => {
    setLoading(true)
    try {
      const [settingsRes, groupsRes] = await Promise.all([
        authFetch('/api/settings/evaluation'),
        authFetch('/api/rubric-groups'),
      ])

      if (!settingsRes.ok) throw new Error('Failed to load settings')

      const data = await settingsRes.json()
      setMetrics(data.metrics || [])
      setPromptTemplate(data.promptTemplate || '')
      setVisualPromptTemplate(data.visualPromptTemplate || '')
      setDefaultLlmProvider(data.defaultLlmProvider || 'openai-gpt4')
      setGuidancePrompt(data.guidancePrompt || '')
      setActiveRubricGroupId(data.activeRubricGroupId || null)

      if (groupsRes.ok) {
        const groupsData = await groupsRes.json()
        setRubricGroups(groupsData.groups || [])
      }

      setHasChanges(false)
    } catch (error) {
      console.error('Error loading settings:', error)
      toast.error('Failed to load settings')
    } finally {
      setLoading(false)
    }
  }

  const saveSettings = async () => {
    // Validate weights
    const totalWeight = metrics.reduce((sum, m) => sum + m.weight, 0)
    if (Math.abs(totalWeight - 100) > 0.01) {
      toast.error('Weights must sum to exactly 100%')
      return
    }

    // Validate metrics count
    if (metrics.length === 0) {
      toast.error('At least 1 metric is required')
      return
    }

    if (metrics.length > 15) {
      toast.error('Maximum 15 metrics allowed')
      return
    }

    // Validate prompt
    if (!promptTemplate.includes('{{criteria_list}}')) {
      toast.error('Prompt template must include {{criteria_list}} placeholder')
      return
    }

    if (!visualPromptTemplate.includes('{{deck_content}}')) {
      toast.error('Visual analysis prompt must include {{deck_content}} placeholder')
      return
    }

    setSaving(true)
    try {
      const response = await authFetch('/api/settings/evaluation', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metrics,
          promptTemplate,
          visualPromptTemplate,
          defaultLlmProvider,
          guidancePrompt,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to save settings')
      }

      toast.success('Settings saved successfully!')
      setHasChanges(false)
    } catch (error) {
      console.error('Error saving settings:', error)
      toast.error('Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const resetToDefaults = async () => {
    if (!confirm('Are you sure you want to reset to default settings? This will discard all your customizations.')) {
      return
    }

    setSaving(true)
    try {
      const response = await authFetch('/api/settings/evaluation/reset', {
        method: 'POST',
      })

      if (!response.ok) {
        throw new Error('Failed to reset settings')
      }

      const data = await response.json()
      setMetrics(data.metrics || [])
      setPromptTemplate(data.promptTemplate || '')
      setVisualPromptTemplate(data.visualPromptTemplate || '')
      setDefaultLlmProvider(data.defaultLlmProvider || 'openai-gpt4')
      setGuidancePrompt(data.guidancePrompt || '')
      setActiveRubricGroupId(null)
      setRubricGroups((prev) => prev.map((g) => ({ ...g, is_active: false })))
      setHasChanges(false)
      toast.success('Settings reset to defaults')
    } catch (error) {
      console.error('Error resetting settings:', error)
      toast.error('Failed to reset settings')
    } finally {
      setSaving(false)
    }
  }

  const addMetric = () => {
    const newMetric: EvaluationMetric = {
      id: `metric_${Date.now()}`,
      name: 'New Metric',
      description: 'Description of this evaluation criterion',
      weight: 0,
      order: metrics.length + 1,
      min_score: 1,
      max_score: 10,
    }
    setMetrics([...metrics, newMetric])
    setHasChanges(true)
  }

  const updateMetric = (index: number, updated: EvaluationMetric) => {
    const newMetrics = [...metrics]
    newMetrics[index] = updated
    setMetrics(newMetrics)
    setHasChanges(true)
  }

  const deleteMetric = (index: number) => {
    if (metrics.length === 1) {
      toast.error('Cannot delete the last metric')
      return
    }
    if (confirm('Are you sure you want to delete this metric?')) {
      const newMetrics = metrics.filter((_, i) => i !== index)
      // Re-order remaining metrics
      newMetrics.forEach((m, i) => {
        m.order = i + 1
      })
      setMetrics(newMetrics)
      setHasChanges(true)
    }
  }

  const moveMetric = (index: number, direction: 'up' | 'down') => {
    if (
      (direction === 'up' && index === 0) ||
      (direction === 'down' && index === metrics.length - 1)
    ) {
      return
    }

    const newMetrics = [...metrics]
    const targetIndex = direction === 'up' ? index - 1 : index + 1
    ;[newMetrics[index], newMetrics[targetIndex]] = [newMetrics[targetIndex], newMetrics[index]]

    // Update order values
    newMetrics.forEach((m, i) => {
      m.order = i + 1
    })

    setMetrics(newMetrics)
    setHasChanges(true)
  }

  if (checking) {
    return <div className="container mx-auto py-8">Checking access...</div>
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-[#0FA4AF]" />
          <span className="text-lg font-semibold text-[#003135]">Loading settings...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white py-10 px-6">
      <div className="mx-auto w-full max-w-5xl space-y-8">
        {/* Header */}
        <div className="text-center">
          <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-[#003135]">
            Evaluation Configuration
          </h2>
          <p className="mt-3 text-sm md:text-base text-gray-600">
            Configure the admin-owned rubric, model defaults, and prompt templates used across evaluations.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6 border-b border-gray-200">
          <Button
            variant="ghost"
            onClick={() => setActiveTab('rubric')}
            className={`rounded-b-none font-semibold ${
              activeTab === 'rubric'
                ? 'text-white bg-[#024950] hover:bg-[#024950]'
                : 'text-gray-600 hover:text-[#003135] hover:bg-gray-100'
            }`}
          >
            Rubric
          </Button>
          <Button
            variant="ghost"
            onClick={() => setActiveTab('model')}
            className={`rounded-b-none font-semibold ${
              activeTab === 'model'
                ? 'text-white bg-[#024950] hover:bg-[#024950]'
                : 'text-gray-600 hover:text-[#003135] hover:bg-gray-100'
            }`}
          >
            Model & Guidance
          </Button>
          <Button
            variant="ghost"
            onClick={() => setActiveTab('prompts')}
            className={`rounded-b-none font-semibold ${
              activeTab === 'prompts'
                ? 'text-white bg-[#024950] hover:bg-[#024950]'
                : 'text-gray-600 hover:text-[#003135] hover:bg-gray-100'
            }`}
          >
            Prompts
          </Button>
        </div>

        {/* Rubric Tab */}
        {activeTab === 'rubric' && (
          <div className="space-y-6">
            {/* Rubric group selector */}
            <Card className="rounded-2xl border border-gray-200 shadow-xl">
              <CardContent className="p-6 md:p-8">
                <RubricGroupSelector
                  groups={rubricGroups}
                  activeGroupId={activeRubricGroupId}
                  currentMetrics={metrics}
                  onGroupsChange={setRubricGroups}
                  onActiveGroupChange={(groupId, newMetrics) => {
                    setActiveRubricGroupId(groupId)
                    setMetrics(newMetrics)
                    setHasChanges(false)
                  }}
                />
              </CardContent>
            </Card>

            {/* Weight validator */}
            <Card className="rounded-2xl border border-gray-200 shadow-xl">
              <CardContent className="p-6 md:p-8">
                <WeightValidator metrics={metrics} />
              </CardContent>
            </Card>

            {/* Metrics list */}
            <div className="space-y-4">
              {metrics.map((metric, index) => (
                <MetricCard
                  key={metric.id}
                  metric={metric}
                  onUpdate={(updated) => updateMetric(index, updated)}
                  onDelete={() => deleteMetric(index)}
                  onMoveUp={() => moveMetric(index, 'up')}
                  onMoveDown={() => moveMetric(index, 'down')}
                  canMoveUp={index > 0}
                  canMoveDown={index < metrics.length - 1}
                />
              ))}
            </div>

            {/* Add metric button */}
            <Button
              onClick={addMetric}
              variant="outline"
              className="w-full h-12 border-dashed border-2 border-gray-300 hover:border-[#024950] hover:bg-[#F8FBFB] text-gray-600 hover:text-[#003135] font-semibold"
              disabled={metrics.length >= 15}
            >
              <Plus className="h-4 w-4 mr-2" />
              Add New Metric {metrics.length >= 15 && '(Maximum reached)'}
            </Button>
          </div>
        )}

        {/* Model Tab */}
        {activeTab === 'model' && (
          <div className="space-y-8">
            <Card className="rounded-2xl border border-gray-200 shadow-xl">
              <CardHeader>
                <CardTitle className="text-lg text-[#003135]">Default Evaluation Model</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <p className="text-sm text-gray-600">
                  This provider is used as the default for new evaluation runs unless an admin explicitly selects another model at run time.
                </p>
                <LLMProviderSelector
                  selectedProvider={defaultLlmProvider}
                  onProviderChange={(provider) => {
                    setDefaultLlmProvider(provider)
                    setHasChanges(true)
                  }}
                />
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-gray-200 shadow-xl">
              <CardHeader>
                <CardTitle className="text-lg text-[#003135]">Global Guidance Prompt</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-gray-600">
                  Use this to enforce evaluation standards across all judges. Include tone, rigor, evidence expectations, or experiment-specific instructions.
                </p>
                <Textarea
                  value={guidancePrompt}
                  onChange={(e) => {
                    setGuidancePrompt(e.target.value)
                    setHasChanges(true)
                  }}
                  rows={8}
                  className="font-mono text-sm bg-white border-gray-200 focus-visible:ring-2 focus-visible:ring-[#024950] focus-visible:ring-offset-0"
                  placeholder="Example: Be strict about evidence quality. Penalize claims that are not supported by traction, customer proof, or a credible go-to-market plan."
                />
                <p className="text-xs text-gray-500 text-right">
                  {guidancePrompt.length} characters
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Prompt Tab */}
        {activeTab === 'prompts' && (
          <div className="space-y-8">
            <PromptEditor
              value={promptTemplate}
              onChange={(val) => {
                setPromptTemplate(val)
                setHasChanges(true)
              }}
            />

            <Card className="rounded-2xl border border-dashed border-gray-200 shadow-md">
              <CardHeader>
                <CardTitle className="text-lg text-[#003135]">Visual Analysis Prompt</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-gray-600">
                  Customize the multimodal prompt sent to GPT Vision for slide design reviews. Include
                  <code className="mx-1 rounded bg-gray-100 px-1 py-0.5 text-xs text-gray-800">
                    {'{{deck_content}}'}
                  </code>
                  (required) and optionally
                  <code className="mx-1 rounded bg-gray-100 px-1 py-0.5 text-xs text-gray-800">
                    {'{{deck_url}}'}
                  </code>
                  . The global guidance prompt is applied to deck evaluations, not this visual prompt.
                </p>
                <Textarea
                  value={visualPromptTemplate}
                  onChange={(e) => {
                    setVisualPromptTemplate(e.target.value)
                    setHasChanges(true)
                  }}
                  rows={12}
                  className="font-mono text-sm bg-white border-gray-200 focus-visible:ring-2 focus-visible:ring-[#024950] focus-visible:ring-offset-0"
                />
                <p className="text-xs text-gray-500 text-right">
                  {visualPromptTemplate.length} characters
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 mt-8 pt-6 border-t border-gray-200">
          <Button
            variant="outline"
            onClick={resetToDefaults}
            disabled={saving}
            className="w-full md:w-auto h-12 border-gray-300 text-gray-600 hover:text-[#003135] hover:bg-gray-100 font-semibold"
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            Reset to Defaults
          </Button>
          <div className="flex items-center gap-3">
            {hasChanges && (
              <span className="text-sm font-medium text-amber-600">● Unsaved changes</span>
            )}
            <Button
              onClick={saveSettings}
              disabled={saving || !hasChanges}
              className="h-12 px-6 text-white font-semibold"
              style={{ backgroundColor: saving || !hasChanges ? '#9CA3AF' : '#024950' }}
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Save Changes
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
