'use client'

import { useState, useEffect, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { LLMProviderSelector } from '@/components/llm-provider-selector'
import { LLM_CONFIGS } from '@/lib/llm-providers'
import type { LLMProvider } from '@/lib/types'
import { X, RefreshCw } from 'lucide-react'

interface ReEvaluateModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: (llmProvider: LLMProvider, useSameJudges: boolean, includeVisualAnalysis: boolean) => Promise<void>
  currentLLMProvider: LLMProvider
  visualAnalysisEnabled: boolean
}

export function ReEvaluateModal({
  isOpen,
  onClose,
  onConfirm,
  currentLLMProvider,
  visualAnalysisEnabled,
}: ReEvaluateModalProps) {
  const [selectedLLMProvider, setSelectedLLMProvider] = useState<LLMProvider>(currentLLMProvider)
  const [useSameJudges, setUseSameJudges] = useState(true)
  const [includeVisualAnalysis, setIncludeVisualAnalysis] = useState(visualAnalysisEnabled)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const visionProviders = useMemo(
    () => Object.entries(LLM_CONFIGS)
      .filter(([, config]) => config.supportsVision)
      .map(([key]) => key as LLMProvider),
    []
  )

  useEffect(() => {
    if (isOpen) {
      setSelectedLLMProvider(currentLLMProvider)
      setIncludeVisualAnalysis(visualAnalysisEnabled)
    }
  }, [isOpen, currentLLMProvider, visualAnalysisEnabled])

  useEffect(() => {
    if (includeVisualAnalysis) {
      const config = LLM_CONFIGS[selectedLLMProvider]
      if (!config?.supportsVision && visionProviders.length > 0) {
        setSelectedLLMProvider(visionProviders[0])
      }
    }
  }, [includeVisualAnalysis, selectedLLMProvider, visionProviders])

  if (!isOpen) return null

  const handleConfirm = async () => {
    setIsSubmitting(true)
    try {
      await onConfirm(selectedLLMProvider, useSameJudges, includeVisualAnalysis)
      onClose()
    } catch (error) {
      console.error('Re-evaluate failed:', error)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-2xl mx-4 bg-white rounded-3xl shadow-2xl overflow-y-auto max-h-[90vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#003135] to-[#024950] p-6 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <RefreshCw className="size-6" />
              <h2 className="text-2xl font-bold">Re-evaluate Pitch Deck</h2>
            </div>
            <button
              onClick={onClose}
              className="text-white/80 hover:text-white transition-colors"
            >
              <X className="size-6" />
            </button>
          </div>
          <p className="text-white/80 mt-2">
            Generate new evaluations without re-uploading the deck
          </p>
        </div>

        {/* Content */}
        <div className="p-8 space-y-6">
          {/* LLM Model Selection */}
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-3">
              Select AI Model
            </label>
            <LLMProviderSelector
              selectedProvider={selectedLLMProvider}
              onProviderChange={setSelectedLLMProvider}
              requiresVision={includeVisualAnalysis}
            />
            <p className="text-sm text-slate-500 mt-2">
              Choose which AI model to use for generating evaluations
            </p>
          </div>

          {/* Judge Selection */}
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-3">
              Judge Selection
            </label>
            <div className="space-y-3">
              {/* Same Judges Option */}
              <label
                className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                  useSameJudges
                    ? 'border-[#0FA4AF] bg-[#0FA4AF]/5'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="judgeSelection"
                  checked={useSameJudges}
                  onChange={() => setUseSameJudges(true)}
                  className="mt-1 size-4 text-[#0FA4AF] focus:ring-[#0FA4AF]"
                />
                <div className="flex-1">
                  <div className="font-semibold text-slate-900">Use Same 3 Panels</div>
                  <div className="text-sm text-slate-600 mt-1">
                    Re-evaluate with the same 3 panel assignments currently attached to this deck
                  </div>
                </div>
              </label>

              {/* Different Judges Option */}
              <label
                className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                  !useSameJudges
                    ? 'border-[#0FA4AF] bg-[#0FA4AF]/5'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="judgeSelection"
                  checked={!useSameJudges}
                  onChange={() => setUseSameJudges(false)}
                  className="mt-1 size-4 text-[#0FA4AF] focus:ring-[#0FA4AF]"
                />
                <div className="flex-1">
                  <div className="font-semibold text-slate-900">Select Different 3 Panels</div>
                  <div className="text-sm text-slate-600 mt-1">
                    Randomly assign 3 new judges (one per panel) with different perspectives
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Visual Analysis */}
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-3">
              Visual Analysis
            </label>
            <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4">
              <div>
                <div className="font-semibold text-slate-900">Include visual slide analysis</div>
                <div className="text-sm text-slate-600 mt-1">
                  Adds a GPT-based review of slide design, layout, and storytelling (may increase evaluation time).
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-[#0FA4AF] focus:ring-[#0FA4AF]"
                  checked={includeVisualAnalysis}
                  onChange={(e) => setIncludeVisualAnalysis(e.target.checked)}
                />
                Enable
              </label>
            </div>
          </div>

          {/* Warning */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <div className="text-amber-600 text-xl">⚠️</div>
              <div>
                <div className="font-semibold text-amber-900">Warning</div>
                <div className="text-sm text-amber-700 mt-1">
                  This action will <strong>delete all existing evaluations</strong> for this deck
                  and generate new ones. This cannot be undone.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-8 py-6 flex items-center justify-end gap-3">
          <Button
            onClick={onClose}
            disabled={isSubmitting}
            variant="outline"
            className="px-6"
          >
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isSubmitting}
            className="px-6 text-white font-semibold"
            style={{ backgroundColor: '#024950' }}
          >
            {isSubmitting ? (
              <>
                <RefreshCw className="size-4 mr-2 animate-spin" />
                Re-evaluating...
              </>
            ) : (
              <>
                <RefreshCw className="size-4 mr-2" />
                Confirm Re-evaluation
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}
