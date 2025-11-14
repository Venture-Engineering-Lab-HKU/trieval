'use client'

import type { LLMProvider, LLMConfig } from '@/lib/types'

export const LLM_CONFIGS: Record<LLMProvider, LLMConfig> = {
  'openai-gpt4': {
    provider: 'openai-gpt4',
    model: 'GPT-4',
    description: ''
  },
  'openai-gpt3.5': {
    provider: 'openai-gpt3.5',
    model: 'GPT-3.5 Turbo',
    description: ''
  },
  'deepseek': {
    provider: 'deepseek',
    model: 'DeepSeek',
    description: ''
  },
  'grok-beta': {
    provider: 'grok-beta',
    model: 'Grok Beta',
    description: ''
  },
  'openai-gpt-oss-120b': {
    provider: 'openai-gpt-oss-120b',
    model: 'GPT-OSS 120B',
    description: ''
  },
  'openai-gpt-oss-20b': {
    provider: 'openai-gpt-oss-20b',
    model: 'GPT-OSS 20B',
    description: ''
  },
  'qwen-qwen3-32b': {
    provider: 'qwen-qwen3-32b',
    model: 'Qwen3 32B',
    description: ''
  },
  'moonshot-kimi-k2-instruct': {
    provider: 'moonshot-kimi-k2-instruct',
    model: 'Kimi K2 Instruct',
    description: ''
  },
  'meta-llama-guard-4-12b': {
    provider: 'meta-llama-guard-4-12b',
    model: 'Llama Guard 4 12B',
    description: ''
  },
  'openai-gpt4o': {
    provider: 'openai-gpt4o',
    model: 'GPT-4o',
    description: 'Supports multimodal inputs',
    supportsVision: true,
  },
  'openai-gpt4o-mini': {
    provider: 'openai-gpt4o-mini',
    model: 'GPT-4o Mini',
    description: 'Cost-efficient multimodal',
    supportsVision: true,
  }
}

export const LLM_PROVIDER_ORDER: LLMProvider[] = [
  'openai-gpt4',
  'openai-gpt4o',
  'openai-gpt4o-mini',
  'openai-gpt3.5',
  'deepseek',
  'grok-beta',
  'openai-gpt-oss-120b',
  'openai-gpt-oss-20b',
  'qwen-qwen3-32b',
  'moonshot-kimi-k2-instruct',
  'meta-llama-guard-4-12b',
]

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
        <div className="text-sm font-semibold" style={{ color: '#003135' }}>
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
                  ? 'bg-[#AFDDE5] border-l-4 border-l-[#024950]'
                  : 'hover:bg-gray-50'
              }`}
              onClick={() => onProviderChange(provider)}
            >
              <div className="flex items-center space-x-3">
                <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                  isSelected
                    ? 'border-[#024950] bg-[#024950]'
                    : 'border-gray-300'
                }`}>
                  {isSelected && (
                    <div className="w-2 h-2 rounded-full bg-white" />
                  )}
                </div>
                <div>
                  <div className={`font-medium ${
                    isSelected ? 'text-[#003135]' : 'text-gray-900'
                  }`}>
                    {config.model}
                  </div>
                </div>
              </div>

              {isSelected && (
                <div className="text-sm font-medium" style={{ color: '#024950' }}>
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
