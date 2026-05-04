'use client'

import { LLM_CONFIGS, LLM_PROVIDER_ORDER } from '@/lib/llm-providers'
import type { LLMProvider, LLMConfig } from '@/lib/types'

interface LLMProviderSelectorProps {
  selectedProvider: LLMProvider
  onProviderChange: (provider: LLMProvider) => void
  requiresVision?: boolean
}

export function LLMProviderSelector({
  selectedProvider,
  onProviderChange,
  requiresVision = false,
}: LLMProviderSelectorProps) {
  const orderedEntries = LLM_PROVIDER_ORDER
    .filter(provider => LLM_CONFIGS[provider])
    .map(provider => [provider, LLM_CONFIGS[provider]] as [LLMProvider, LLMConfig])

  const displayConfigs = orderedEntries.filter(([, config]) =>
    requiresVision ? config.supportsVision : true
  )

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <div className="text-sm font-semibold" style={{ color: '#0e0f0c' }}>
          Select evaluation model
        </div>
        <div className="text-xs text-gray-500">
          {displayConfigs.length} models available
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        {displayConfigs.map(([provider, config], index) => {
          const isSelected = selectedProvider === provider
          const isLast = index === displayConfigs.length - 1

          return (
            <div
              key={provider}
              className={`flex items-center justify-between p-4 cursor-pointer transition-colors ${
                !isLast ? 'border-b border-gray-100' : ''
              } ${
                isSelected
                  ? 'bg-[#e2f6d5] border-l-4 border-l-[#163300]'
                  : 'hover:bg-gray-50'
              }`}
              onClick={() => onProviderChange(provider)}
            >
              <div className="flex items-center space-x-3">
                <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                  isSelected
                    ? 'border-[#163300] bg-[#163300]'
                    : 'border-gray-300'
                }`}>
                  {isSelected && (
                    <div className="w-2 h-2 rounded-full bg-white" />
                  )}
                </div>
                <div>
                  <div className={`font-medium ${
                    isSelected ? 'text-[#0e0f0c]' : 'text-gray-900'
                  }`}>
                    {config.model}
                  </div>
                </div>
              </div>

              {isSelected && (
                <div className="text-sm font-medium" style={{ color: '#163300' }}>
                  Selected
                </div>
              )}
            </div>
          )
        })}
      </div>
      {requiresVision && displayConfigs.length === 0 && (
        <p className="text-xs text-amber-700">
          Visual analysis requires a vision-capable model. Disable it or add one to proceed.
        </p>
      )}
    </div>
  )
}
