'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { UploadCloud, FileText, X, CheckCircle2, Loader2 } from 'lucide-react'

export default function UploadPage() {
  const [teamName, setTeamName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [enableVisualAnalysis, setEnableVisualAnalysis] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  const handleFiles = (files: FileList | null) => {
    const selectedFile = files?.[0]
    if (
      selectedFile &&
      (selectedFile.type === 'application/pdf' || selectedFile.name.toLowerCase().endsWith('.pdf'))
    ) {
      setFile(selectedFile)
    } else {
      toast('Please select a PDF file')
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files)
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    handleFiles(e.dataTransfer.files)
  }

  const removeFile = () => {
    setFile(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!teamName || !file) {
      toast('Please fill in all fields')
      return
    }

    setUploading(true)

    try {
      // 1. Create or get team
      const { data: existingTeam } = await supabase
        .from('teams')
        .select('team_id')
        .eq('team_name', teamName)
        .single()

      let teamId: string

      if (existingTeam) {
        teamId = existingTeam.team_id
      } else {
        const { data: newTeam, error: teamError } = await supabase
          .from('teams')
          .insert({ team_name: teamName })
          .select('team_id')
          .single()

        if (teamError || !newTeam) {
          throw new Error('Failed to create team')
        }
        teamId = newTeam.team_id
      }

      // 2. Upload PDF to Supabase storage
      const fileName = `${teamId}-before-${Date.now()}.pdf`
      const { error: uploadError } = await supabase.storage
        .from('pitch-decks')
        .upload(fileName, file)

      if (uploadError) {
        console.error('Upload error:', uploadError)
        throw new Error('Failed to upload file')
      }

      // 3. Get public URL
      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(fileName)

      // 4. Create deck record
      const { data: deck, error: deckError } = await supabase
        .from('decks')
        .insert({
          team_id: teamId,
          version: 'before',
          file_url: urlData.publicUrl,
          status: 'uploaded',
          enable_visual_analysis: enableVisualAnalysis
        })
        .select('deck_id')
        .single()

      if (deckError || !deck) {
        throw new Error('Failed to create deck record')
      }

      // 5. Extract PDF text in the background (don't wait for it)
      fetch(`/api/decks/${deck.deck_id}/extract-text`, {
        method: 'POST'
      }).catch(error => {
        console.error('Background PDF extraction failed:', error)
        // Don't show error to user as this is background processing
      })

      // 6. Redirect to assignment page
      router.push(`/decks/${deck.deck_id}/assign`)

    } catch (error) {
      console.error('Upload error:', error)
      toast.error('Upload failed. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white py-10 px-6">
      <div className="mx-auto w-full max-w-2xl space-y-8">
        <div className="text-center">
          <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-[#003135]">
            Upload Pitch Deck
          </h2>
          <p className="mt-3 text-sm md:text-base text-gray-600">
            Submit your deck for professional VC evaluation
          </p>
        </div>

        <Card className="rounded-2xl border border-gray-200 shadow-xl">
          <CardContent className="p-6 md:p-8">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="teamName" className="text-sm font-semibold text-[#003135]">
                  Team Name
                </Label>
                <Input
                  id="teamName"
                  type="text"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Enter your team name"
                  required
                  className="h-12 bg-white border-gray-200 focus-visible:ring-2 focus-visible:ring-[#024950] focus-visible:ring-offset-0"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="file" className="text-sm font-semibold text-[#003135]">
                  Pitch Deck PDF
                </Label>

                <input
                  id="file"
                  ref={inputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => inputRef.current?.click()}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click() }}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`rounded-xl border-2 border-dashed p-8 transition-colors text-center cursor-pointer ${isDragging ? 'border-[#024950] bg-[#F2FBFB]' : 'border-gray-300 hover:border-[#024950] hover:bg-[#F8FBFB]'}`}
                >
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E7F1F2] text-[#024950]">
                    <UploadCloud className="h-6 w-6" />
                  </div>
                  <div className="mt-3">
                    <p className="text-sm font-medium text-[#003135]">
                      Drag & drop your PDF here
                    </p>
                    <p className="text-xs text-gray-500">
                      or click to browse • PDF only
                    </p>
                  </div>
                </div>

                {file && (
                  <div className="mt-3 rounded-lg border border-[#E0EFF0] bg-gray-50 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#E7F1F2] text-[#024950]">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#003135]">{file.name}</p>
                          <p className="text-xs text-[#024950]">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                        <button
                          type="button"
                          onClick={removeFile}
                          className="inline-flex items-center justify-center rounded-md p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                          aria-label="Remove file"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <Button
                type="submit"
                className="w-full h-12 rounded-xl bg-[#024950] hover:bg-[#003135] text-white font-semibold text-base"
                disabled={uploading || !file || !teamName}
              >
                {uploading ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Uploading...
                  </span>
                ) : (
                  'Upload Deck'
                )}
              </Button>

              {/* <div className="rounded-xl border border-dashed border-[#AFDDE5] bg-[#F5FBFC] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-[#003135]">Visual Analysis (GPT Vision)</p>
                    <p className="text-xs text-gray-600">
                      Enable an AI design review of each slide. Adds ~30-60s and extra API cost per deck.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-sm text-[#003135]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-gray-300 text-[#024950] focus:ring-[#024950]"
                      checked={enableVisualAnalysis}
                      onChange={(e) => setEnableVisualAnalysis(e.target.checked)}
                    />
                    Include
                  </label>
                </div>
              </div> */}

              <p className="text-xs text-gray-500 text-center">
                We only accept PDFs. Your files are securely stored.
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
