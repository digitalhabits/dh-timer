#!/usr/bin/env node
/**
 * Stop a release build that has no updater key in it: its copies would
 * refuse each update, and people would have to download every version by hand.
 */
const { plugins } = require("../src-tauri/tauri.direct.conf.json");

if (!plugins.updater.pubkey) {
  console.error('src-tauri/tauri.direct.conf.json has no public key ("pubkey"). See "Direct downloads" in README.md.');
  process.exit(1);
}
