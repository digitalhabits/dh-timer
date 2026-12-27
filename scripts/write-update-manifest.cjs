#!/usr/bin/env node
/**
 * Print latest.json, which an installed copy reads to find a newer version
 * (src-tauri/src/updates.rs), for the update files in a directory.
 *
 *   node scripts/write-update-manifest.cjs 0.3.0 \
 *     https://github.com/digitalhabits/dh-timer/releases/download/v0.3.0 files > latest.json
 *
 * All three must be there. Without one, its copies would hear of no update.
 */
const fs = require("node:fs");
const path = require("node:path");

/** Each update file, and the computers it is for. */
const FILES = {
  "Digital-Habits-Timer_mac.app.tar.gz": ["darwin-aarch64", "darwin-x86_64"],
  "Digital-Habits-Timer_windows_x64-setup.exe": ["windows-x86_64"],
  "Digital-Habits-Timer_windows_arm64-setup.exe": ["windows-aarch64"],
};

const [version, baseUrl, dir] = process.argv.slice(2);
if (!version || !baseUrl || !dir) {
  console.error("usage: write-update-manifest.cjs <version> <download-base-url> <directory>");
  process.exit(1);
}

const platforms = {};
for (const [file, names] of Object.entries(FILES)) {
  for (const needed of [file, `${file}.sig`]) {
    if (!fs.existsSync(path.join(dir, needed))) {
      console.error(`${needed} is missing from ${dir}`);
      process.exit(1);
    }
  }
  const signature = fs.readFileSync(path.join(dir, `${file}.sig`), "utf8").trim();
  for (const name of names) platforms[name] = { signature, url: `${baseUrl}/${file}` };
}
console.log(JSON.stringify({ version, pub_date: new Date().toISOString(), platforms }, null, 2));
