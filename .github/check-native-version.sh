#!/usr/bin/env bash
# Over-the-air updates only reach apps with the same "version" (runtimeVersion policy appVersion).
# When native code changed since the given commit, that version must be raised: otherwise phones with
# the old APK would download code that they cannot run.
# Usage: check-native-version.sh <commit of the previous release>
set -euo pipefail
base=$1

version() { node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).expo.version'; }
native_hash() { (cd "$1" && npx expo-updates fingerprint:generate --platform android | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).hash'); }

if ! git cat-file -e "$base:eas.json" 2>/dev/null; then
  echo "No APK was released from $base; nothing to compare"
  exit 0
fi

old_version=$(git show "$base:app.json" | version)
new_version=$(version < app.json)
if [ "$old_version" != "$new_version" ]; then
  echo "Version raised from $old_version to $new_version"
  exit 0
fi

old=$(mktemp -d)
trap 'git worktree remove --force "$old" > /dev/null 2>&1 || true' EXIT
git worktree add --detach "$old" "$base" > /dev/null 2>&1
(cd "$old" && npm ci --no-audit --no-fund > /dev/null)
old_hash=$(native_hash "$old")
new_hash=$(native_hash .)
if [ -z "$old_hash" ] || [ -z "$new_hash" ]; then
  echo "::error::Could not compute the native fingerprint"
  exit 1
fi
if [ "$old_hash" != "$new_hash" ]; then
  echo "::error file=app.json::Native code, the icon or the app settings changed. Raise \"version\" in app.json (now $new_version) so that a new APK is built."
  exit 1
fi
echo "Native code unchanged; version $new_version can be updated over the air"
