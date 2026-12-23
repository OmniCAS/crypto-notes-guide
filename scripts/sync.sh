#!/usr/bin/env bash
# Clone or update github.com/anthropics/crypto-notes into upstream/crypto-notes (not tracked here).
#   sh scripts/sync.sh            Markdown only: partial clone (no file contents fetched except Markdown and licences).
#   sh scripts/sync.sh --full     the whole repository, Lean included (a few GB; for scripts/lean_stats.py).
# Set HTTPS_PROXY in the environment if GitHub is slow. Then run: python3 scripts/extract.py
set -euo pipefail
cd "$(dirname "$0")/.."
URL=https://github.com/anthropics/crypto-notes.git
DIR=upstream/crypto-notes
mkdir -p upstream
if [[ ! -d $DIR/.git ]]; then
  if [[ "${1:-}" == "--full" ]]; then
    git clone "$URL" "$DIR"
  else
    git clone --filter=blob:none --no-checkout "$URL" "$DIR"
    git -C "$DIR" sparse-checkout set --no-cone '/*.md' '/LICENSE*' '/notes/*/*.md'
    git -C "$DIR" checkout main
  fi
else
  git -C "$DIR" pull --ff-only
fi
echo "upstream at $(git -C "$DIR" rev-parse --short HEAD) ($(git -C "$DIR" log -1 --format=%cs))"
