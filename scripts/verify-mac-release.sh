#!/bin/bash
# Verify the actual app in every production DMG and ZIP, not the staged bundle.
set -euo pipefail
release_dir=${1:?release directory required}
version=${2:?version required}
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
work=$(mktemp -d "${RUNNER_TEMP:-/tmp}/lz-release-verify.XXXXXX")
mounted=0
cleanup() {
  if [[ "$mounted" == 1 ]]; then hdiutil detach "$work/mount" -force || true; fi
  rm -rf "$work"
}
trap cleanup EXIT
mkdir "$work/mount"
verify_app() {
  local app=$1 arch=$2
  [[ -d "$app" ]]
  codesign --verify --deep --strict --verbose=2 "$app"
  codesign -dv --verbose=4 "$app" 2>&1 | grep -F 'Authority=Developer ID Application:'
  xcrun stapler validate "$app"
  spctl --assess --type execute --verbose=4 "$app"
  [[ "$(lipo -archs "$app/Contents/MacOS/LZ Loops")" == "$arch" ]]
  [[ "$(lipo -archs "$app/Contents/Resources/ffmpeg/ffmpeg")" == "$arch" ]]
}
for arch in arm64 x64; do
  native=$arch; [[ "$arch" != x64 ]] || native=x86_64
  dmg="$release_dir/LZ.Loops-$version-$arch.dmg"
  zip="$release_dir/LZ.Loops-$version-$arch-mac.zip"
  [[ -s "$dmg" && -s "$zip" ]]
  mkdir -p "$work/mount"
  hdiutil attach -nobrowse -readonly -mountpoint "$work/mount" "$dmg"
  mounted=1
  verify_app "$work/mount/LZ Loops.app" "$native"
  hdiutil detach "$work/mount"; mounted=0
  mkdir "$work/$arch"
  ditto -x -k "$zip" "$work/$arch"
  verify_app "$work/$arch/LZ Loops.app" "$native"
done
