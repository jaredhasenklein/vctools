#!/bin/bash
# Signs Dashboard Companion with Mozilla and publishes it for Firefox.
# Run by .github/workflows/companion-firefox.yml, not by hand.
#
# Everything goes on one GitHub release with a fixed tag, because the tag is in
# the update address built into every installed copy. Never rename or delete it.
#   dashboard-companion-v<version>.xpi  one per version, kept
#   dashboard-companion.xpi             the newest (the install link)
#   updates.json                        what installed copies check for updates
#
# Mozilla signs each version number once. If this version is already on the
# release, it is published again as is, so a re-run is safe.
#
# Needs: GH_TOKEN, GITHUB_REPOSITORY, WEB_EXT_API_KEY, WEB_EXT_API_SECRET
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=dashboard-companion-firefox
REPO=$GITHUB_REPOSITORY
VERSION=$(node -p "require('./dashboard_companion/manifest.json').version")
XPI="dashboard-companion-v${VERSION}.xpi"
OUT=dist/firefox
rm -rf "$OUT" && mkdir -p "$OUT/signed"

# The upload API, not `gh release upload`: Firefox offers to install the file
# only when it is served as application/x-xpinstall.
upload() { # <file> <name> <content type>
  local old
  old=$(gh api --paginate "repos/$REPO/releases/$RELEASE/assets" --jq ".[] | select(.name == \"$2\") | .id")
  if [ -n "$old" ]; then gh api -X DELETE "repos/$REPO/releases/assets/$old"; fi
  gh api -X POST -H "Content-Type: $3" --input "$1" --silent \
    "https://uploads.github.com/repos/$REPO/releases/$RELEASE/assets?name=$2"
  echo "Published $2"
}

if gh release download "$TAG" -R "$REPO" -p "$XPI" -D "$OUT" 2>/dev/null; then
  echo "::notice::Version $VERSION is already signed. Bump the version in dashboard_companion/manifest.json to release new changes."
else
  if [ -z "${WEB_EXT_API_KEY:-}" ] || [ -z "${WEB_EXT_API_SECRET:-}" ]; then
    echo "::error::Add the repository secrets AMO_JWT_ISSUER and AMO_JWT_SECRET, then re-run this job."
    exit 1
  fi
  bash tools/package-dashboard-companion.sh
  npx web-ext sign --channel=unlisted --source-dir=dist/dashboard-companion \
    --artifacts-dir="$OUT/signed" --approval-timeout=900000 --no-input
  mv "$OUT"/signed/*.xpi "$OUT/$XPI"
fi

gh release view "$TAG" -R "$REPO" >/dev/null 2>&1 ||
  gh release create "$TAG" -R "$REPO" --latest=false --title "Dashboard Companion for Firefox" --notes ""
RELEASE=$(gh api "repos/$REPO/releases/tags/$TAG" --jq .id)

BASE="https://github.com/$REPO/releases/download/$TAG"
node tools/firefox-updates.mjs "$OUT/$XPI" "$BASE/$XPI" > "$OUT/updates.json"
# The version's own file stays as first published. updates.json goes last, so
# it never points to a file that isn't there.
gh api --paginate "repos/$REPO/releases/$RELEASE/assets" --jq '.[].name' | grep -qx "$XPI" ||
  upload "$OUT/$XPI" "$XPI" application/x-xpinstall
upload "$OUT/$XPI" dashboard-companion.xpi application/x-xpinstall
upload "$OUT/updates.json" updates.json application/json

gh release edit "$TAG" -R "$REPO" --latest=false --notes "Current version: $VERSION

In Firefox, open [dashboard-companion.xpi]($BASE/dashboard-companion.xpi) and choose **Add**. Firefox keeps it up to date.

Unofficial. Not affiliated with *FIRST*."
