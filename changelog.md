# Changelog

Changes for each release of Digital Habits: Timer. The store "What's New"
text is made from this file by `scripts/changelog-to-store-whats-new.cjs`:
the line under the version, then every section but Internal. Bullets can
start with `[macos]` or `[windows]` when only one system has the change.
Write for people who use the app, in plain sentences, as in To-Do's
changelog-style.md.

## v0.3.1

This update changes the publisher name on the Windows download.

### Timer

- [windows] The Windows download is now signed by Centre for Digital Habits
  CIC, our current name. Before, Windows showed our former name, Reduce
  Digital Distraction Ltd.

## v0.3.0

This update lets you choose the colour and size of your timer.

### Timer

- Choose a colour in Settings: yellow, cream, blue, green or black. Or pick
  Custom to choose your own background and text colours.
- Make the timer shorter without making the digits smaller. The width now
  sets the size of the digits, and the height only the room around them.
- The timer opens at the size you last gave it.
- Start, pause and reset are now in a row at the top, so the time stays
  still when you point at the timer.
- Settings has a Done button.
- A welcome note says who makes the app and asks you to agree to the
  licence agreement. Nothing is counted before you agree.
- When the timer is stopped, you can find a link to support the Centre for
  Digital Habits under the time.
- The app has a new icon.

### Internal

- The store pictures are made from the app's own page, in the style of
  Phone-Free 2FA's.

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
