# Evaluation contracts

This package will own the versioned, portable representation of evaluation
profiles, experiment manifests, task identity, and normalized results.

The first migration does not declare either existing application model canonical:

- the web app stores profiles across Supabase records and version tables;
- the desktop app stores self-contained immutable snapshots in SQLite.

Before moving either implementation here, add fixtures proving that both a
TypeScript adapter and a Rust adapter can round-trip the portable format without
losing scoring, judge, prompt, evidence, or version metadata.
