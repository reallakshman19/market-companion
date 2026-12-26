#!/usr/bin/env bash
# Publishes what changed, under this archive's own name.
set -euo pipefail
git config user.name Market_DB
git config user.email Market_DB@localhost
for name in news official companies funds mood coverage.csv; do
  if [ -e "$name" ]; then git add -A -- "$name"; fi
done
if git diff --cached --quiet; then echo "Nothing new"; exit 0; fi
git commit -q -m "Update"
for turn in 1 2 3; do
  if git push -q origin HEAD:main; then exit 0; fi
  # The programs themselves may have been renewed meanwhile. Data only ever changes here.
  git pull -q --rebase origin main
  sleep $((turn * 5))
done
git push -q origin HEAD:main
