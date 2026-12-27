# Digital Habits: Timer

A simple timer that stays visible on your screen. The app has one window: a
sticky note with a countdown, on top of your other windows. It has no title
bar and no other windows.

## Use

- Move the pointer onto the note to show the controls.
- Click the time to set it. Type `25`, `25:30`, `1:30:00` or `1h 30m`.
- Type `0`, or leave the field empty, to count up as a stopwatch.
- Push Enter to save the time and start. Push Esc to cancel.
- Push Space to start or pause. Push R to reset.
- Drag the note from any point to move it.
- Drag the left, right or bottom edge, or a lower corner, to resize it.
- Click the round button at the top left, or push ⌘Q, to quit.
- Click the gear at the top right, or push ⌘,, to choose the colour. You
  can also turn off the anonymous usage count there.
- The first time, agree to the licence agreement on the welcome note.
- The app opens at the last time you set, or as a stopwatch if that was
  `0`. The first time, it opens at 10 minutes.

The width of the note sets the size of the digits, and its height the room
above and below them. The digits get smaller in a short note only when there
is almost no room left. The app opens at the size you last gave the note.

When the time is up, the app plays a chime and the note glows. A time that
you type is kept, also after you quit. Reset goes back to it.

## Commands

1. Run `pnpm install` once.
2. Run `pnpm app:dev` to open the app with live reload.
3. Run `pnpm app:build` to build the app.

The built app is in `src-tauri/target/release/bundle/macos/Digital Habits Timer.app`.

### Mac App Store

Run `pnpm app:build:mas` on a Mac. It makes
`for-distribution/Digital-Habits-Timer.pkg` for App Store Connect, the same
way as To-Do: built with `macOSPrivateApi` off, sandboxed
(`src-tauri/entitlements.mas.plist`), signed with the company's Apple
Distribution and Mac Installer identities, with the Mac App Store
provisioning profile for `org.digitalhabits.timer` inside. Nothing uploads it.

### Microsoft Store

On Windows, with the Windows SDK, run `pnpm app:build:win-store`. It makes
one MSIX for x64 and one for ARM64 in `for-distribution/`. They are not
signed: Partner Center signs them on upload. Upload them by hand under
Packages. The script submits nothing.

### Direct downloads

For people who cannot use a store, for example on a computer that their
workplace manages.

- `pnpm app:build:direct`, on a Mac, makes one `.dmg` for all Macs.
- `pnpm app:build:direct:win`, on Windows, makes an installer for x64 and one
  for ARM64. They install for one person, with no administrator password. Add
  `-Unsigned` for a test build.

The files are in `for-distribution/`. Their names have no version, so these
links always lead to the newest published release:

- `https://github.com/digitalhabits/dh-timer/releases/latest/download/Digital-Habits-Timer_mac.dmg`
- `https://github.com/digitalhabits/dh-timer/releases/latest/download/Digital-Habits-Timer_windows_x64-setup.exe`

These copies ask GitHub if there is a newer version, when they open and every
six hours. The note then shows "Update to …". Nothing is downloaded before a
click on it. A store build has no updater in it.

The updater accepts only files that are signed with our key. Its public half
is `pubkey` in `src-tauri/tauri.direct.conf.json`. The private half and its
password are in `~/.tauri/dh-timer-updater.key` and
`~/.tauri/dh-timer-updater.key.password` on the maintainer's Mac, and are
never committed. Do not make a new key: copies that are already installed
would refuse every later update.

To release them: Actions → "Release" → Run workflow, with "make" set to
"downloads-and-draft-release". Read the draft on GitHub, and publish it. The
head of `.github/workflows/release.yml` lists the secrets.

### Releasing to both stores

On GitHub: Actions → "Release" → Run workflow. It builds the `.pkg` and the
two `.msix` files, and, when asked, sends them to App Store Connect and
Partner Center with the texts in `store-listing/` and What's New from
`changelog.md`. It works as To-Do's release does, with the same secrets; the
head of `.github/workflows/release.yml` lists them.

For a release:

1. Bump the version in `package.json`, `src-tauri/tauri.conf.json` and
   `src-tauri/Cargo.toml`.
2. Add a section for it at the top of `changelog.md`.
3. Run "Release" with "submit_mac_app_store" and "submit_microsoft_store".

## How it works

- The page is plain TypeScript in `src/main.ts`, with no framework.
- The Rust shell is in `src-tauri/src/lib.rs`.
- On macOS the window is an NSPanel, as the To-Do focus window. It floats
  above full-screen apps and shows on every Space.
- On Windows and Linux the window is a plain always-on-top window.
- The window cannot be closed on its own. Quit the app to close it.

## Font and icons

The note uses Schibsted Grotesk, under the SIL Open Font License
(`src/fonts/OFL.txt`), and icons from Lucide (`src/lucide-LICENSE.txt`).

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md)
first: we ask you to accept a short contributor agreement.

## Licence

Copyright © Centre for Digital Habits CIC and contributors.

The code is licensed under the GNU General Public License, version 3 only
(`GPL-3.0-only`). See [`LICENSE`](LICENSE). The licence does not cover our name,
logos and icons, or those of others. See [`NOTICE.md`](NOTICE.md).
