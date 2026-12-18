#!/usr/bin/env bash
# Publish the built Windows installer as the PC auto-update. Usage: NULL_UPDATE_KEY=... bash scripts/publish-update.sh
# The key lives outside the repo (project files: release-signing/update-key.txt). Run `npm run dist:win` first.
set -euo pipefail
V=$(node -p "require('./package.json').version"); F="release/NULL-Setup-$V.exe"
[ -f "$F" ] || { echo "Missing $F (run npm run dist:win)"; exit 1; }
URL="${NULL_UPDATE_URL:-https://null-server-8t37.onrender.com/updates/}"
curl -fsS -m 900 -X PUT -H "x-update-key: ${NULL_UPDATE_KEY:?set NULL_UPDATE_KEY}" -H 'content-type: application/octet-stream' --data-binary @"$F" "${URL}upload?file=NULL-Setup-$V.exe&version=$V"; echo
curl -fsS "${URL}latest.json"; echo
