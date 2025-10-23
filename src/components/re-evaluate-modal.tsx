'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { LLMProviderSelector } from '@/components/llm-provider-selector'
import type { LLMProvider } from '@/lib/types'
import { X, RefreshCw } from 'lucide-react'

interface ReEvaluateModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: (llmProvider: LLMProvider, useSameJudges: boolean) => Promise<void>
  currentLLMProvider: LLMProvider
}

export function ReEvaluateModal({
  isOpen,
  onClose,
  onConfirm,
  currentLLMProvider,
}: ReEvaluateModalProps) {
  const [selectedLLMProvider, setSelectedLLMProvider] = useState<LLMProvider>(currentLLMProvider)
  const [useSameJudges, setUseSameJudges] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!isOpen) return null

  const handleConfirm = async () => {
    setIsSubmitting(true)
    try {
      await onConfirm(selectedLLMProvider, useSameJudges)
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
                  <div className="font-semibold text-slate-900">Use Same 5 Judges</div>
                  <div className="text-sm text-slate-600 mt-1">
                    Re-evaluate with the same judges currently assigned to this deck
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
                  <div className="font-semibold text-slate-900">Select Different 5 Judges</div>
                  <div className="text-sm text-slate-600 mt-1">
                    Randomly assign 5 new judges with different perspectives
                  </div>
                </div>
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
