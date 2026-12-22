import { MAX_UPLOAD_BYTES } from '@/lib/workspace/materials'

// Settings of the founder submit link (migration 56). Nothing here is secret.
export const COMPETITION_SUBMIT_CONFIG = {
  // One deck per startup: a PDF or a PowerPoint file (.pptx). The ceiling is
  // the same one every upload has (lib/workspace/materials.ts); a larger file
  // is refused before upload and deleted after.
  maxFileBytes: MAX_UPLOAD_BYTES,
  // A competition stops taking new startups past this many (replacements still work).
  maxEntries: 1000,
  // Storage folder (bucket pitch-decks) for decks sent through a submit link.
  storageFolder: 'competition-submissions',
  // Text field limits.
  maxStartupName: 120,
  maxFounderName: 120,
  maxTracks: 12,
  maxTrackName: 60,
} as const
