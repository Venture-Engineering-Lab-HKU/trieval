# Evaluation contracts

This package owns the versioned, portable representation of evaluation profiles
and standard experiment runs.

Both applications now consume the same profile shape:

- the desktop stores it as a self-contained SQLite snapshot;
- the web app maps its normalized Supabase rubric, prompt, and judge records into
  this shape and stores the remaining profile defaults in
  `evaluation_profiles.profile_config`.

Blind A5/A8 remains a desktop-only protocol for now. The hosted flow accepts
only the standard protocol until its provider-backed implementation is ready.
