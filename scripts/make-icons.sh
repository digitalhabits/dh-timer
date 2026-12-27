#!/bin/sh
# Make every size in src-tauri/icons from the two drawings: app-icon.svg for the
# Mac, app-icon-windows.svg for the .ico and the Microsoft Store logos.
set -eu
cd "$(dirname "$0")/.."

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

pnpm tauri icon src-tauri/app-icon.svg -o "$tmp/mac"
pnpm tauri icon src-tauri/app-icon-windows.svg -o "$tmp/windows"

out=src-tauri/icons
cp "$tmp/mac/icon.icns" "$tmp/mac/icon.png" "$tmp/mac/32x32.png" "$tmp/mac/64x64.png" \
  "$tmp/mac/128x128.png" "$tmp/mac/128x128@2x.png" "$out/"
cp "$tmp/windows/icon.ico" "$tmp/windows/StoreLogo.png" "$tmp/windows"/Square*Logo.png "$out/"
