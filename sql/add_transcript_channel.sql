-- Migration: add dual-channel video analysis support (Whisper speech + Gemini visual)
-- Run this against your Supabase project via the SQL editor.

-- 1. Extend video_analyses with transcript channel columns
ALTER TABLE public.video_analyses
  ADD COLUMN IF NOT EXISTS transcript_text         text,
  ADD COLUMN IF NOT EXISTS transcript_provider     varchar,
  ADD COLUMN IF NOT EXISTS transcript_model        varchar,
  ADD COLUMN IF NOT EXISTS gemini_visual_raw       jsonb,
  ADD COLUMN IF NOT EXISTS synthesis_prompt        text;

-- transcript_provider values:
--   'groq-whisper'     - Groq whisper-large-v3-turbo
--   'openai-whisper'   - OpenAI whisper-1
--   'youtube-captions' - YouTube Innertube caption API
--   'loom-native'      - Loom VTT transcript CDN
--   'gemini-audio'     - Gemini native audio (fallback, no separate whisper)
--   'none'             - No transcript available

-- 2. Extend video_assets with extracted audio storage columns
ALTER TABLE public.video_assets
  ADD COLUMN IF NOT EXISTS audio_storage_path      text,
  ADD COLUMN IF NOT EXISTS audio_storage_bucket    varchar;

-- audio_storage_path: Supabase Storage path to the extracted MP3 audio file
-- (populated client-side via ffmpeg.wasm extraction before upload)
