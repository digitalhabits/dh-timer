# Changelog

Changes for each release of Digital Habits: Timer. The store "What's New"
text is made from this file by `scripts/changelog-to-store-whats-new.cjs`:
the line under the version, then every section but Internal. Bullets can
start with `[macos]` or `[windows]` when only one system has the change.
Write for people who use the app, in plain sentences, as in To-Do's
changelog-style.md.

## v0.2.0

This is the first version of Digital Habits: Timer in the stores.

### Timer

- A small timer that floats above every other window, like a sticky note.
- Click the time and type 25, 25:30, 1:30:00 or 1h 30m to set it. Press
  Enter to start.
- Type 0 to count up, as a stopwatch.
- The timer opens at the last time you set, a stopwatch included.
- A soft chime and a glow when the time is up.
- Once a day the app sends one anonymous count, with an ID that changes
  every month, so we know how many people use it. Turn it off in Settings.

### Internal

- The Mac App Store and Microsoft Store packages are built and sent to the
  stores from GitHub Actions, as To-Do's are.
