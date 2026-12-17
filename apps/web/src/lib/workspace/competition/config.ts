// Settings of the founder submit link (migration 56). Nothing here is secret.
export const COMPETITION_SUBMIT_CONFIG = {
  // One PDF per startup. Larger files are refused before upload and deleted after.
  maxFileBytes: 40 * 1024 * 1024,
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
