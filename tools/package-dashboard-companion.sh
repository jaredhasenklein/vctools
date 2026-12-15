#!/bin/bash
# Builds the Chrome Web Store upload zip from dashboard_companion/.
# Usage (from the repo root): bash tools/package-dashboard-companion.sh
# Output: dist/dashboard-companion/ (the files Chrome needs) and
#         dist/dashboard-companion-v<version>.zip (upload this one)
#
# Only what is listed in SHIP is packaged, so notes stay out by default. A new
# folder the extension needs (such as icons/) must be added here; the check
# below fails if the manifest names a file that wasn't packaged.
set -euo pipefail
cd "$(dirname "$0")/.."
SHIP=(manifest.json popup src)

VERSION=$(node -p "require('./dashboard_companion/manifest.json').version")
STAGE=dist/dashboard-companion
OUT="dist/dashboard-companion-v${VERSION}.zip"
rm -rf "$STAGE" dist/dashboard-companion-v*.zip
mkdir -p "$STAGE"
for f in "${SHIP[@]}"; do cp -R "dashboard_companion/$f" "$STAGE/"; done
find "$STAGE" \( -name .DS_Store -o -name Thumbs.db -o -name '*.md' \) -delete

node tools/check-package.mjs "$STAGE"
(cd "$STAGE" && zip -qr -X "../../$OUT" .)
echo "Packaged $OUT"
unzip -l "$OUT"
