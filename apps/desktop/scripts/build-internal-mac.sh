#!/bin/sh
set -eu

app_path="src-tauri/target/release/bundle/macos/TriEval Experiment Desktop.app"
signed_zip="src-tauri/target/release/bundle/macos/TriEval Experiment Desktop-signed.zip"
staging_dir="$(mktemp -d /private/tmp/trieval-signing.XXXXXX)"
staged_app="$staging_dir/TriEval Experiment Desktop.app"
verify_dir="$staging_dir/verify"

trap 'rm -rf "$staging_dir"' EXIT

TAURI_CONFIG='{"bundle":{"resources":{"private/TriEval.shared.env":"TriEval.shared.env"}}}' \
  TRIEVAL_INTERNAL_BUNDLE=1 \
  pnpm tauri build --bundles app
ditto --noextattr "$app_path" "$staged_app"
xattr -cr "$staged_app"
codesign --force --deep --sign - "$staged_app"
codesign --verify --deep --strict "$staged_app"
ditto -c -k --keepParent "$staged_app" "$signed_zip"
mkdir -p "$verify_dir"
ditto -x -k "$signed_zip" "$verify_dir"
codesign --verify --deep --strict "$verify_dir/TriEval Experiment Desktop.app"
