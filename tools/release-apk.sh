#!/bin/sh
# Publishes the signed release APK of Five Blooms as a public GitHub release.
#
# Usage: tools/release-apk.sh [--dry-run] [APK]
#   APK defaults to the newest android/app/build/outputs/apk/release/five-blooms-*.apk
#   (by version sort); build one with tools/build-apk.sh. --dry-run runs every check, reports
#   each refusal, prints the release plan and the release notes, and creates nothing; it exits
#   1 when a real run would refuse.
#
# It refuses (exit 1, reason on stderr) when:
#   1. the APK is not signed for Android 8.0+ with the expected key: apksigner verify
#      --min-sdk-version 26 must pass and the signing certificate's SHA-256 must be
#      764166d60887c5bc1816a0ead92a8d53e13cae09b8e987004425690ac9dd7de6. Updates install over
#      an old copy only when signed with the same key, so a different key must be caught here.
#   2. the tag v<versionName> already exists on the public repository, either as a git tag or
#      as a release. Releases are never overwritten or moved; bump versionName and rebuild.
#   3. the public repository's main does not hold the site build this APK ships with. The
#      APK's assets/ are exactly the game web files it bundles; every one must exist in the
#      public main tree at the same path with the same git blob id, and app/index.html (the
#      download page) must exist there. This keeps the app and the site on the same game
#      build, so a round played in either verifies the same way. Publish the site first with
#      tools/publish.sh.
#
# The release is public, not a draft and not a prerelease, and names the single asset
# five-blooms.apk, downloadable from
# https://github.com/VeigaPunk/five-blooms-online/releases/latest/download/five-blooms.apk
#
# Needs: git, gh logged in, unzip, sha256sum, Android build-tools (apksigner, aapt2) and
# JDK 17+ (JAVA_HOME, default /usr/lib/jvm/java-21-openjdk).
set -eu

repo=${FIVE_BLOOMS_PUBLIC_REPO:-VeigaPunk/five-blooms-online}
expected_cert=764166d60887c5bc1816a0ead92a8d53e13cae09b8e987004425690ac9dd7de6

usage() {
  echo "usage: tools/release-apk.sh [--dry-run] [APK]" >&2
}

dry_run=
apk=
for arg in "$@"; do
  case $arg in
    --dry-run) dry_run=1 ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "unknown option: $arg" >&2; usage; exit 2 ;;
    *) [ -z "$apk" ] || { echo "at most one APK path" >&2; usage; exit 2; }; apk=$arg ;;
  esac
done

# A refusal ends a real run; a dry run notes it and goes on so the whole plan is still shown.
refused=
refuse() {
  for line in "$@"; do echo "refusing: $line" >&2; done
  [ -n "$dry_run" ] || exit 1
  refused=1
}

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

if [ -n "$apk" ]; then
  [ -f "$apk" ] || { echo "APK not found: $apk" >&2; exit 1; }
  apk_dir=$(cd "$(dirname "$apk")" && pwd)
  apk=$apk_dir/$(basename "$apk")
else
  # shellcheck disable=SC2012 # APK names are ours: five-blooms-<version>.apk
  apk=$(ls -1 android/app/build/outputs/apk/release/five-blooms-*.apk 2>/dev/null | sort -V | tail -n 1)
  [ -n "$apk" ] || { echo "no release APK found in android/app/build/outputs/apk/release; run tools/build-apk.sh first" >&2; exit 1; }
  apk=$root/$apk
fi

: "${ANDROID_HOME:=${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
export ANDROID_HOME
if [ -z "${JAVA_HOME:-}" ] && [ -d /usr/lib/jvm/java-21-openjdk ]; then JAVA_HOME=/usr/lib/jvm/java-21-openjdk; fi
[ -n "${JAVA_HOME:-}" ] && export JAVA_HOME && PATH="$JAVA_HOME/bin:$PATH"
# shellcheck disable=SC2012 # same version-sort pick as tools/build-apk.sh
bt=$(ls -d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -n 1)
[ -x "$bt/apksigner" ] || { echo "Android build-tools (apksigner) not found under $ANDROID_HOME/build-tools" >&2; exit 1; }
[ -x "$bt/aapt2" ] || { echo "Android build-tools (aapt2) not found under $ANDROID_HOME/build-tools" >&2; exit 1; }
for cmd in gh git unzip sha256sum; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "$cmd not found in PATH" >&2; exit 1; }
done

badging=$("$bt/aapt2" dump badging "$apk")
version=$(printf '%s\n' "$badging" | sed -n "s/.*versionName='\([^']*\)'.*/\1/p")
version_code=$(printf '%s\n' "$badging" | sed -n "s/.*versionCode='\([^']*\)'.*/\1/p")
[ -n "$version" ] || { echo "could not read versionName from $apk" >&2; exit 1; }
[ -n "$version_code" ] || { echo "could not read versionCode from $apk" >&2; exit 1; }
tag=v$version

if ! "$bt/apksigner" verify --min-sdk-version 26 "$apk" >/dev/null; then
  refuse "$apk is not signed for Android 8.0+ or its signature is broken"
fi
cert=$("$bt/apksigner" verify --print-certs "$apk" 2>/dev/null | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')
if [ "$cert" != "$expected_cert" ]; then
  refuse "$apk is signed with certificate ${cert:-<none>}, expected $expected_cert" \
    "updates only install over an existing app when signed with the same key"
fi

tag_exists=
if gh api "repos/$repo/git/ref/tags/$tag" >/dev/null 2>&1; then tag_exists=1; fi
if gh release view "$tag" -R "$repo" >/dev/null 2>&1; then tag_exists=1; fi
if [ -n "$tag_exists" ]; then
  refuse "tag $tag already exists on $repo; bump versionName and rebuild instead of re-releasing"
fi

tmp=$(mktemp -d -t five-blooms-release.XXXXXX)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM

mkdir -p "$tmp/apk"
unzip -q "$apk" -d "$tmp/apk"
assets=$tmp/apk/assets
[ -d "$assets" ] || { echo "refusing: $apk bundles no assets/ directory" >&2; exit 1; }

tree_raw=$tmp/public-tree.raw
tree=$tmp/public-tree
if ! gh api "repos/$repo/git/trees/main?recursive=1" \
  --jq '(.truncated | tostring), (.tree[] | select(.type=="blob") | "\(.sha) \(.path)")' > "$tree_raw"; then
  echo "refusing: could not read the git tree of $repo main" >&2
  exit 1
fi
if [ "$(head -n 1 "$tree_raw")" = true ]; then
  echo "refusing: the git tree of $repo main is truncated, so it cannot be checked" >&2
  exit 1
fi
tail -n +2 "$tree_raw" | awk '{ sha=$1; sub(/^[^ ]+ /, ""); print sha "\t" $0 }' > "$tree"

mismatch=$tmp/site-mismatch
find "$assets" -type f | sort | while IFS= read -r file; do
  rel=${file#"$assets/"}
  want=$(awk -F '\t' -v p="$rel" '$2 == p { print $1; exit }' "$tree")
  got=$(git hash-object "$file")
  if [ -z "$want" ]; then
    printf 'missing from public main: %s\n' "$rel"
  elif [ "$want" != "$got" ]; then
    printf 'different from public main: %s\n' "$rel"
  fi
done > "$mismatch"
if ! awk -F '\t' '$2 == "app/index.html" { found=1; exit } END { exit !found }' "$tree"; then
  printf 'missing from public main: %s\n' app/index.html >> "$mismatch"
fi

count=$(wc -l < "$mismatch" | tr -d ' ')
if [ "$count" -gt 0 ]; then
  echo "$repo main does not hold the site build this APK ships with ($count differing path(s)):" >&2
  head -n 20 "$mismatch" >&2
  [ "$count" -le 20 ] || echo "... and $((count - 20)) more" >&2
  refuse "the site is not published yet; publish it first (tools/publish.sh)"
fi

size=$(wc -c < "$apk")
sha=$(sha256sum "$apk" | cut -d' ' -f1)
notes=$tmp/notes.md
# GitHub keeps every line break in release notes, so each paragraph is one line.
cat > "$notes" <<EOF
Five Blooms is a garden hand game: stake play coins with a garden host, take turns planting five seeds, and the best bed of blooms takes the pot. Every round's dice can be checked afterwards with Verify. Play coins only; nothing is bought or sold.

The same game plays in the browser: https://veigapunk.github.io/five-blooms-online/

EOF

# What's new in this version, for players, when design/release-notes/<versionName>.md exists.
whats_new=design/release-notes/$version.md
if [ -f "$whats_new" ]; then
  { printf '## What'"'"'s new in %s\n\n' "$version"; cat "$whats_new"; echo; } >> "$notes"
fi

cat >> "$notes" <<EOF
## Install

The app needs Android 8.0 or later. It asks for no permissions, works offline and is a small download ($(((size + 500) / 1000)) KB).

1. On the phone, download [five-blooms.apk](https://github.com/$repo/releases/latest/download/five-blooms.apk) (also listed under Assets below).
2. Open the downloaded file.
3. The app is not from the Play Store, so Android asks first: allow your browser or file app to install unknown apps.
4. Tap Install.

The [download page](https://veigapunk.github.io/five-blooms-online/app/) has the same steps with more detail. Updates install over an existing copy because they are signed with the same key; there is no need to uninstall the old version first, and your purse and settings stay.

## Verify the download

- Version: $version (version code $version_code)
- File SHA-256: \`$sha\`
- Signing certificate SHA-256: \`$expected_cert\`

A file with this SHA-256 and this signing certificate is the build published here.
EOF

if [ -n "$dry_run" ]; then
  echo "Release plan"
  echo "  Repo:        $repo"
  echo "  Tag:         $tag"
  echo "  Title:       Five Blooms $version"
  echo "  Target:      main"
  echo "  Asset name:  five-blooms.apk"
  echo "  Source:      $apk"
  echo "  Size:        $size bytes"
  echo "  SHA-256:     $sha"
  echo "  Certificate: $cert"
  echo "  Latest:      true"
  echo "  Prerelease:  false"
  echo
  echo "Release notes:"
  cat "$notes"
  echo
  if [ -n "$refused" ]; then echo "Dry run: nothing created. A real run would refuse (see above)."; exit 1; fi
  echo "Dry run: nothing created."
  exit 0
fi

mkdir -p "$tmp/asset"
cp "$apk" "$tmp/asset/five-blooms.apk"
gh release create "$tag" "$tmp/asset/five-blooms.apk" -R "$repo" --target main \
  --title "Five Blooms $version" --notes-file "$notes" --latest
echo "Download: https://github.com/$repo/releases/latest/download/five-blooms.apk"
