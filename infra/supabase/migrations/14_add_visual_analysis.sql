-- Add visual analysis configuration and storage

-- Allow decks to remember whether visual analysis was requested
ALTER TABLE decks
  ADD COLUMN IF NOT EXISTS enable_visual_analysis BOOLEAN NOT NULL DEFAULT false;

-- Store customizable prompt template for visual analysis
ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS visual_analysis_prompt_template TEXT NOT NULL DEFAULT
'You are an expert venture design partner who evaluates the visual quality of startup pitch decks. Review the following pitch deck content and provide a JSON response with overall design feedback and slide-by-slide issues. Focus on readability, layout consistency, storytelling flow, branding, typography, use of visuals, and data presentation.

Response JSON format:
{
  "overall_visual_score": 0-10 number,
  "summary": "2-3 bullet sentences summarizing the biggest wins and gaps",
  "themes": ["short theme 1", "short theme 2"],
  "slides": [
    {
      "slide_number": number,
      "title_guess": "optional short name for the slide",
      "issues": ["bullet issue 1", "issue 2"],
      "highlights": ["optional positive note"],
      "severity": "low|medium|high"
    }
  ],
  "recommendations": ["action 1", "action 2"]
}

Always include at least the first 3 slides and any other slides that stand out (max 8 total).'::text;

-- Table for storing visual analysis runs
CREATE TABLE IF NOT EXISTS visual_analyses (
  visual_analysis_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL REFERENCES decks(deck_id) ON DELETE CASCADE,
  model_used VARCHAR(100) NOT NULL,
  prompt_used TEXT,
  summary TEXT,
  themes JSONB DEFAULT '[]'::jsonb,
  recommendations JSONB DEFAULT '[]'::jsonb,
  slide_findings JSONB NOT NULL DEFAULT '[]'::jsonb,
  overall_visual_score NUMERIC(4,2),
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_visual_analyses_deck_id
  ON visual_analyses(deck_id);
