#!/bin/bash
# Build the Mac download: one disk image for Apple silicon and Intel, for
# people who do not use the App Store. This is Mail's build
# (dh-mail, apps/mail/scripts/build-standalone.sh), without what is Mail's own.
#
#   pnpm app:build:direct
#
# It makes, in for-distribution/:
#   Digital-Habits-Timer_mac.dmg              the download
#   Digital-Habits-Timer_mac.app.tar.gz(.sig) what an installed copy updates from
#
# The names have no version, so that a link to the newest release never changes:
#   https://github.com/digitalhabits/dh-timer/releases/latest/download/<name>
#
# From the environment, all of it set in the Release workflow:
#   APPLE_CERTIFICATE, APPLE_CERTIFICATE_PASSWORD   the Developer ID .p12, or
#   APPLE_SIGNING_IDENTITY     the name of one in the keychain. With neither,
#                              the build is for a test on this Mac only.
#   APPLE_ID, APPLE_PASSWORD, APPLE_TEAM_ID         to notarize
#   TAURI_SIGNING_PRIVATE_KEY(_PASSWORD)            to sign the update file, or
#   ~/.tauri/dh-timer-updater.key(.password)
#
# More arguments go to `tauri build`.
set -euo pipefail
cd "$(dirname "$0")/.."

TARGET="${BUILD_MAC_TARGET:-universal-apple-darwin}"
OUT="for-distribution/Digital-Habits-Timer_mac"

if [ -z "${APPLE_CERTIFICATE:-}" ] && [ -z "${APPLE_SIGNING_IDENTITY:-}" ]; then
  echo "No Developer ID: this build opens on this Mac only." >&2
  export APPLE_SIGNING_IDENTITY="-"
fi

KEY_FILE="$HOME/.tauri/dh-timer-updater.key"
if [ -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ] && [ -f "$KEY_FILE" ]; then
  TAURI_SIGNING_PRIVATE_KEY="$(cat "$KEY_FILE")"
  export TAURI_SIGNING_PRIVATE_KEY
  if [ -f "$KEY_FILE.password" ]; then
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat "$KEY_FILE.password")"
    export TAURI_SIGNING_PRIVATE_KEY_PASSWORD
  fi
fi

if [ -n "${CI:-}" ]; then
  # A release that cannot be opened or updated must not be made.
  node scripts/check-updater-key.cjs
  for name in APPLE_CERTIFICATE APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID TAURI_SIGNING_PRIVATE_KEY; do
    if [ -z "${!name:-}" ]; then echo "No $name." >&2; exit 1; fi
  done
fi

CONFIG=(--config src-tauri/tauri.direct.conf.json)
if [ -n "${TAURI_SIGNING_PRIVATE_KEY:-}" ]; then
  CONFIG+=(--config src-tauri/tauri.updater.conf.json)
else
  echo "No updater key: this build makes no update file." >&2
fi

for t in aarch64-apple-darwin x86_64-apple-darwin; do
  case "$TARGET" in universal-apple-darwin | "$t") rustup target add "$t" >/dev/null 2>&1 ;; esac
done

BUNDLE="src-tauri/target/$TARGET/release/bundle"
rm -rf "$BUNDLE/dmg" "$BUNDLE/macos"
# A build for release: only then does the usage count run (src/usage-ping.ts).
# For a test without it, set VITE_TIMER_STORE to nothing.
VITE_TIMER_STORE="${VITE_TIMER_STORE-mac}" pnpm tauri build --target "$TARGET" --bundles app,dmg --features direct "${CONFIG[@]}" "$@"

mkdir -p for-distribution
rm -f "$OUT".*
cp "$BUNDLE"/dmg/*.dmg "$OUT.dmg"

# Tauri notarizes the app, and then puts it in the image. The image is what
# people open, so it needs its own ticket.
if [ -n "${APPLE_PASSWORD:-}" ]; then
  xcrun notarytool submit "$OUT.dmg" --wait \
    --apple-id "$APPLE_ID" --password "$APPLE_PASSWORD" --team-id "$APPLE_TEAM_ID"
  xcrun stapler staple "$OUT.dmg"
  spctl -a -vvv -t install "$OUT.dmg"
fi

if [ -n "${TAURI_SIGNING_PRIVATE_KEY:-}" ]; then
  cp "$BUNDLE/macos/Digital Habits Timer.app.tar.gz" "$OUT.app.tar.gz"
  cp "$BUNDLE/macos/Digital Habits Timer.app.tar.gz.sig" "$OUT.app.tar.gz.sig"
fi

(cd for-distribution && shasum -a 256 Digital-Habits-Timer_mac.dmg > Digital-Habits-Timer_mac.dmg.sha256)
ls -l "$OUT".*
