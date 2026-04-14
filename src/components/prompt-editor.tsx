'use client'

import { useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Eye } from 'lucide-react'

interface PromptEditorProps {
  value: string
  onChange: (value: string) => void
}

const AVAILABLE_PLACEHOLDERS = [
  { name: 'judge_name', description: "Judge's full name" },
  { name: 'judge_title', description: "Judge's job title" },
  { name: 'judge_firm', description: "Judge's firm name" },
  { name: 'judge_years', description: 'Years of experience in VC' },
  { name: 'judge_expertise', description: 'Comma-separated expertise areas' },
  { name: 'judge_personality', description: 'Personality description' },
  { name: 'judge_investment_strategy', description: 'Investment strategy/focus' },
  { name: 'judge_traits', description: 'Personality traits summary' },
  { name: 'criteria_list', description: 'Auto-generated list of evaluation criteria (required)', required: true },
  { name: 'deck_content', description: 'Extracted text from the pitch deck' },
  { name: 'guidance_prompt', description: 'Global admin guidance appended to every evaluation run' },
  { name: 'example_scores_json', description: 'Structured JSON example matching the active rubric' },
]

export function PromptEditor({ value, onChange }: PromptEditorProps) {
  const [showPreview, setShowPreview] = useState(false)
  const [showHelp, setShowHelp] = useState(true)

  const insertPlaceholder = (placeholder: string) => {
    const textarea = document.getElementById('prompt-editor') as HTMLTextAreaElement
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const newValue = value.substring(0, start) + `{{${placeholder}}}` + value.substring(end)
    onChange(newValue)

    // Move cursor after inserted placeholder
    setTimeout(() => {
      textarea.focus()
      const newPosition = start + placeholder.length + 4 // +4 for {{}}
      textarea.setSelectionRange(newPosition, newPosition)
    }, 0)
  }

  return (
    <div className="space-y-6">
      {/* Help section */}
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-xl font-bold text-[#003135]">Evaluation Prompt Template</h3>
          <p className="text-sm text-gray-600 mt-2">
            Customize the prompt sent to the AI judge. Use placeholders to inject dynamic data.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowHelp(!showHelp)}
          className="border-gray-300 text-gray-600 hover:text-[#003135] hover:bg-gray-100"
        >
          {showHelp ? 'Hide' : 'Show'} Help
        </Button>
      </div>

      {/* Available placeholders */}
      {showHelp && (
        <Card className="rounded-2xl border border-gray-200 shadow-lg bg-[#F8FBFB]">
          <CardContent className="p-6 md:p-8">
            <h4 className="text-sm font-semibold text-[#003135] mb-4">Available Placeholders</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {AVAILABLE_PLACEHOLDERS.map((placeholder) => (
                <div
                  key={placeholder.name}
                  className="flex items-start gap-2 text-sm cursor-pointer hover:bg-white p-3 rounded-xl border border-gray-200 transition-all"
                  onClick={() => insertPlaceholder(placeholder.name)}
                >
                  <Badge
                    variant={placeholder.required ? 'default' : 'secondary'}
                    className="mt-0.5 whitespace-nowrap"
                    style={placeholder.required ? { backgroundColor: '#024950' } : {}}
                  >
                    {`{{${placeholder.name}}}`}
                  </Badge>
                  <span className="text-gray-600 text-xs leading-relaxed">{placeholder.description}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500 mt-4 font-medium">
              Click any placeholder to insert it at the cursor position.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Editor tabs */}
      <div className="flex gap-2 border-b border-gray-200">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowPreview(false)}
          className={`rounded-b-none font-semibold ${
            !showPreview
              ? 'text-white bg-[#024950] hover:bg-[#024950]'
              : 'text-gray-600 hover:text-[#003135] hover:bg-gray-100'
          }`}
        >
          Edit
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowPreview(true)}
          className={`rounded-b-none font-semibold ${
            showPreview
              ? 'text-white bg-[#024950] hover:bg-[#024950]'
              : 'text-gray-600 hover:text-[#003135] hover:bg-gray-100'
          }`}
        >
          <Eye className="h-4 w-4 mr-2" />
          Preview
        </Button>
      </div>

      {/* Editor */}
      {!showPreview ? (
        <div className="relative">
          <Textarea
            id="prompt-editor"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={20}
            className="font-mono text-sm bg-white border-gray-200 focus-visible:ring-2 focus-visible:ring-[#024950] focus-visible:ring-offset-0"
            placeholder="Enter your prompt template here..."
          />
          <div className="absolute bottom-3 right-3 text-xs text-gray-400 bg-white px-2 py-1 rounded border border-gray-200">
            {value.length} characters
          </div>
        </div>
      ) : (
        <Card className="rounded-2xl border border-gray-200 shadow-lg">
          <CardContent className="p-6 md:p-8">
            <div className="prose prose-sm max-w-none">
              <pre className="whitespace-pre-wrap text-sm bg-gray-50 p-6 rounded-xl border border-gray-200 text-gray-700">
                {value || 'No prompt template defined'}
              </pre>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
