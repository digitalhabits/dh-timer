import "./timer.css";

/**
 * The whole app is this one note: a countdown that floats above every other
 * window (src-tauri/src/lib.rs). The controls show when the pointer is on
 * the note. Click the time to set it. A time of 0 counts up instead, as a
 * stopwatch; a default of 0 opens the app as one.
 */

type TauriGlobal = {
  core: { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };
  window: { getCurrentWindow: () => { startDragging: () => Promise<void> } };
};
const tauri = (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;

const isMac = /^Mac/.test(navigator.platform);
// macOS: the window is clear and bigger than the note, with room for the
// note's shadow (timer.css). Other systems draw the window edge themselves.
if (isMac && tauri) document.documentElement.classList.add("note-room");

/** The default time until one is chosen in the settings. */
const FALLBACK_MS = 10 * 60_000;
/** The longest countdown. A stopwatch runs on past it. */
const MAX_MS = 24 * 3_600_000 - 1_000;
const DEFAULT_KEY = "timer.default-ms";
/** Earlier versions kept the last time typed here. The default replaces it. */
const OLD_DURATION_KEY = "timer.duration-ms";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const note = $<HTMLDivElement>("note");
const timeButton = $<HTMLButtonElement>("time");
const timeInput = $<HTMLInputElement>("time-input");
const playButton = $<HTMLButtonElement>("play");
const resetButton = $<HTMLButtonElement>("reset");
const closeButton = $<HTMLButtonElement>("close");
const settingsButton = $<HTMLButtonElement>("settings-button");
const settingsForm = $<HTMLFormElement>("settings");
const defaultInput = $<HTMLInputElement>("default-input");

function readDefault(): number {
  try {
    localStorage.removeItem(OLD_DURATION_KEY);
    const raw = localStorage.getItem(DEFAULT_KEY);
    const saved = Number(raw);
    if (raw !== null && Number.isFinite(saved) && saved >= 0) return Math.min(saved, MAX_MS);
  } catch {
    /* No storage: use the fallback. */
  }
  return FALLBACK_MS;
}

/** What the timer shows each time the app opens. Set in the settings. */
let defaultMs = readDefault();
/** What Reset goes back to: the default, or the last time typed. 0 is a stopwatch. */
let durationMs = defaultMs;
/** While paused: the time left, or in a stopwatch the time counted. */
let heldMs = durationMs;
/**
 * Set while the timer runs: the moment a countdown reaches zero, or the
 * moment a stopwatch would have shown 0:00.
 */
let mark: number | null = null;
let ticker: number | null = null;
let done = false;

const isStopwatch = () => durationMs === 0;

/** What the timer shows now: the time left, or the time counted. */
function shownNow(): number {
  if (mark === null) return heldMs;
  return isStopwatch() ? Date.now() - mark : Math.max(0, mark - Date.now());
}

/**
 * 25:00, or 1:05:00 from one hour up. A countdown rounds up, so 0:00 shows
 * only at the end; a stopwatch rounds down, so 0:01 shows after a second.
 */
function format(ms: number, down = false): string {
  const total = down ? Math.floor(ms / 1000) : Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/**
 * Reads what the reader typed:
 * - `0`, `0:00` or nothing is a stopwatch (0)
 * - `25` is 25 minutes
 * - `25:30` is 25 minutes 30 seconds
 * - `1:30:00` is one and a half hours
 * - `1h 30m`, `90s`, `1.5h` also work
 */
export function parseTime(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/,/g, ".");
  if (!t) return 0;
  let ms: number;
  if (/^\d+(\.\d+)?$/.test(t)) {
    ms = Number(t) * 60_000;
  } else if (/^\d+(:\d{1,2}){1,2}$/.test(t)) {
    const parts = t.split(":").map(Number);
    if (parts.slice(1).some((p) => p >= 60)) return null;
    const [h, m, s] = parts.length === 3 ? parts : [0, parts[0], parts[1]];
    ms = ((h * 60 + m) * 60 + s) * 1000;
  } else {
    const units = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|min|mins|minutes?|s|sec|secs|seconds?)\b/g;
    const rest = t.replace(units, "").trim();
    if (rest) return null;
    ms = 0;
    for (const [, n, unit] of t.matchAll(units)) {
      const per = unit.startsWith("h") ? 3_600_000 : unit.startsWith("m") ? 60_000 : 1000;
      ms += Number(n) * per;
    }
  }
  ms = Math.round(ms / 1000) * 1000;
  return ms >= 0 && ms <= MAX_MS ? ms : null;
}

function render() {
  const running = mark !== null;
  const text = format(shownNow(), isStopwatch());
  timeButton.textContent = text;
  setChars(text.length);
  note.classList.toggle("running", running);
  note.classList.toggle("done", done);
  playButton.classList.toggle("is-running", running);
  playButton.setAttribute("aria-label", running ? "Pause" : "Start");
  resetButton.disabled = !running && !done && heldMs === durationMs;
}

function tick() {
  if (mark !== null && !isStopwatch() && Date.now() >= mark) finish();
  render();
}

function start() {
  if (mark !== null) return;
  if (isStopwatch()) {
    mark = Date.now() - heldMs;
  } else {
    if (done || heldMs <= 0) {
      heldMs = durationMs;
      done = false;
    }
    mark = Date.now() + heldMs;
  }
  ticker = window.setInterval(tick, 200);
  render();
}

function pause() {
  if (mark === null) return;
  heldMs = shownNow();
  mark = null;
  stopTicker();
  render();
}

function reset() {
  mark = null;
  stopTicker();
  heldMs = durationMs;
  done = false;
  render();
}

function stopTicker() {
  if (ticker !== null) window.clearInterval(ticker);
  ticker = null;
}

function finish() {
  mark = null;
  heldMs = 0;
  done = true;
  stopTicker();
  chime();
}

/** Three soft bell notes. Made in the page, so the app carries no sound file. */
function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.45, 0.9].forEach((at) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      const t0 = ctx.currentTime + at;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.25, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.42);
    });
    window.setTimeout(() => void ctx.close(), 1600);
  } catch {
    /* No sound: the note still shows that the time is up. */
  }
}

// --- Set the time --------------------------------------------------------

/** What the field showed when it opened. Enter on it unchanged changes nothing. */
let editorStart = "";

function openEditor() {
  pause();
  timeInput.value = format(done ? durationMs : heldMs, isStopwatch());
  editorStart = timeInput.value;
  timeButton.hidden = true;
  timeInput.hidden = false;
  note.classList.add("editing");
  fitInput();
  timeInput.focus();
  timeInput.select();
}

function closeEditor(save: boolean) {
  if (timeInput.hidden) return;
  if (save && timeInput.value.trim() !== editorStart) {
    const ms = parseTime(timeInput.value);
    if (ms === null) {
      // Not a time: show it, and keep the field open.
      timeInput.classList.remove("invalid");
      void timeInput.offsetWidth;
      timeInput.classList.add("invalid");
      timeInput.select();
      return;
    }
    durationMs = ms;
    heldMs = ms;
    done = false;
  }
  timeInput.hidden = true;
  timeInput.classList.remove("invalid");
  timeButton.hidden = false;
  note.classList.remove("editing");
  render();
}

/** The field is as wide as its text, so it never runs past the note. */
function fitInput() {
  const n = timeInput.value.length;
  timeInput.style.width = `${Math.max(2, n) + 0.3}ch`;
  setChars(n);
}

/**
 * Tell the CSS how wide the time is, in em, so the digits are as big as the
 * note's height allows and shrink only when they would touch the sides.
 * The digits all have one width, so "25:00" and "00:00" measure the same.
 */
const ruler = document.createElement("span");
ruler.className = "time";
ruler.setAttribute("aria-hidden", "true");
Object.assign(ruler.style, {
  position: "absolute",
  visibility: "hidden",
  fontSize: "100px",
  whiteSpace: "pre",
  pointerEvents: "none",
});
document.body.append(ruler);
const widths = new Map<string, number>();

function setChars(n: number) {
  // The widest of what the time can show with this many characters.
  const shape = n >= 7 ? "00:00:00".slice(-n) : n === 4 ? "0:00" : "00:00";
  let wide = widths.get(shape);
  if (wide === undefined) {
    ruler.textContent = shape;
    wide = ruler.getBoundingClientRect().width / 100;
    if (wide > 0) widths.set(shape, wide);
  }
  if (wide && wide > 0) note.style.setProperty("--em-wide", wide.toFixed(3));
}
// Measure again once the font is in: the fallback font has other widths.
void document.fonts.ready.then(() => {
  widths.clear();
  render();
});
timeInput.addEventListener("input", fitInput);

timeButton.addEventListener("click", () => {
  if (dragged) return;
  openEditor();
});
timeInput.addEventListener("keydown", (e) => {
  // The page's own keys (below) must not see this key: Enter would open
  // the field again at once.
  e.stopPropagation();
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "q") quit();
  if (e.key === "Enter") {
    e.preventDefault();
    closeEditor(true);
    if (timeInput.hidden && !e.shiftKey) start();
  } else if (e.key === "Escape") {
    e.preventDefault();
    closeEditor(false);
  }
});
// A click elsewhere on the note keeps a good time and drops one that is
// not. A click outside the window is handled with the window's blur (below).
timeInput.addEventListener("blur", () => {
  window.setTimeout(() => {
    if (!document.hasFocus()) return;
    if (document.activeElement === timeInput) return;
    closeEditor(parseTime(timeInput.value) !== null);
  }, 0);
});
timeInput.addEventListener("animationend", () => timeInput.classList.remove("invalid"));

// --- Settings ------------------------------------------------------------

function openSettings() {
  if (!settingsForm.hidden) return;
  closeEditor(false);
  defaultInput.value = format(defaultMs);
  settingsForm.hidden = false;
  note.classList.add("settings-open");
  settingsButton.setAttribute("aria-expanded", "true");
  defaultInput.focus();
  defaultInput.select();
}

function closeSettings(save: boolean) {
  if (settingsForm.hidden) return;
  if (save) {
    const ms = parseTime(defaultInput.value);
    if (ms === null) {
      defaultInput.classList.remove("invalid");
      void defaultInput.offsetWidth;
      defaultInput.classList.add("invalid");
      defaultInput.select();
      return;
    }
    // A timer that is not in use shows the new default at once. Reset goes
    // to it too, unless a time of its own was typed.
    const untouched = mark === null && !done && heldMs === durationMs;
    if (durationMs === defaultMs) durationMs = ms;
    defaultMs = ms;
    try {
      localStorage.setItem(DEFAULT_KEY, String(ms));
    } catch {
      /* Not kept for next time. */
    }
    if (untouched) {
      durationMs = ms;
      heldMs = ms;
    }
  }
  settingsForm.hidden = true;
  defaultInput.classList.remove("invalid");
  note.classList.remove("settings-open");
  settingsButton.setAttribute("aria-expanded", "false");
  render();
}

settingsButton.addEventListener("click", () => {
  if (dragged) return;
  if (settingsForm.hidden) openSettings();
  else closeSettings(parseTime(defaultInput.value) !== null);
});
// Clicks on the panel and the gear keep the focus in the field, so the
// field's blur (below) does not close the panel first.
for (const el of [settingsForm, settingsButton]) {
  el.addEventListener("mousedown", (e) => {
    if (e.target !== defaultInput && !settingsForm.hidden) e.preventDefault();
  });
}
settingsForm.addEventListener("submit", (e) => {
  e.preventDefault();
  closeSettings(true);
});
defaultInput.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "q") quit();
  if (e.key === "Escape") {
    e.preventDefault();
    closeSettings(false);
  }
});
defaultInput.addEventListener("blur", () => {
  window.setTimeout(() => {
    if (!document.hasFocus()) return;
    if (settingsForm.contains(document.activeElement)) return;
    closeSettings(parseTime(defaultInput.value) !== null);
  }, 0);
});
defaultInput.addEventListener("animationend", () => defaultInput.classList.remove("invalid"));

// A click outside the window (in another app) is the same as Enter: a good
// time is kept, and the timer starts. A time that is not good is dropped.
// An open settings panel keeps a good default and closes.
window.addEventListener("blur", () => {
  // macOS: once the window is not the key window, WebKit does not update
  // :hover and :focus-within, so the corner buttons stayed up. Hide them
  // ourselves until the pointer is back on the note.
  note.classList.add("idle");
  (document.activeElement as HTMLElement | null)?.blur();
  if (!timeInput.hidden) {
    const ok = parseTime(timeInput.value) !== null;
    closeEditor(ok);
    if (ok) start();
  }
  if (!settingsForm.hidden) closeSettings(parseTime(defaultInput.value) !== null);
});

const wake = () => note.classList.remove("idle");
note.addEventListener("pointerenter", wake);
note.addEventListener("pointermove", wake);
window.addEventListener("focus", wake);

// --- Buttons and keys ----------------------------------------------------

playButton.addEventListener("click", () => (mark === null ? start() : pause()));
resetButton.addEventListener("click", reset);
closeButton.addEventListener("click", quit);

function quit() {
  if (tauri) void tauri.core.invoke("quit_timer");
  else window.close();
}

document.addEventListener("keydown", (e) => {
  // ⌘Q (Ctrl+Q elsewhere) quits, also when the menu does not get the key.
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "q") {
    e.preventDefault();
    quit();
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === ",") {
    e.preventDefault();
    openSettings();
    return;
  }
  if (!timeInput.hidden || !settingsForm.hidden) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === " ") {
    e.preventDefault();
    if (mark === null) start();
    else pause();
  } else if (e.key === "r" || e.key === "R") {
    reset();
  } else if (e.key === "Enter" || /^[0-9]$/.test(e.key)) {
    e.preventDefault();
    openEditor();
    if (e.key !== "Enter") {
      timeInput.value = e.key;
      fitInput();
    }
  }
});

// --- Move the window -----------------------------------------------------

/**
 * Drag the note from anywhere. The drag starts only after the pointer moves
 * a few pixels, so a plain click on the time or a button still clicks.
 */
let dragged = false;
note.addEventListener("pointerdown", (e) => {
  dragged = false;
  if (!tauri || e.button !== 0) return;
  if ((e.target as HTMLElement).closest(".ctl, .corner, .time-input, .settings-input, .settings-save")) return;
  const x0 = e.clientX;
  const y0 = e.clientY;
  const onMove = (ev: PointerEvent) => {
    if ((ev.clientX - x0) ** 2 + (ev.clientY - y0) ** 2 < 16) return;
    cleanup();
    dragged = true;
    void tauri.window.getCurrentWindow().startDragging();
  };
  const cleanup = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", cleanup);
    window.removeEventListener("pointercancel", cleanup);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", cleanup);
  window.addEventListener("pointercancel", cleanup);
});

// --- Resize from the note's edges ---------------------------------------

/**
 * On macOS the window is clear and a little bigger than the note, so the
 * window's own edge, where macOS offers to resize, is out in clear air.
 * Strips along the note's left, right and bottom edges, and its lower
 * corners, resize the window from the page instead. Tauri cannot hand a
 * press in the page to the system resize on macOS. This is the same as the
 * To-Do focus window.
 */
type Bounds = { x: number; y: number; width: number; height: number };
type Edge = { x: "left" | "right" | null; y: "bottom" | null };

/** How far a strip reaches either side of the note's edge, in px. */
const REACH = 4;
/** The note's place in the window (timer.css), and the size limits (lib.rs). */
const ROOM = isMac ? { top: 4, side: 10, bottom: 16 } : { top: 0, side: 0, bottom: 0 };
const EXTRA = isMac ? { w: 20, h: 20 } : { w: 0, h: 0 };
const LIMITS = {
  minWidth: 120 + EXTRA.w,
  maxWidth: 900 + EXTRA.w,
  minHeight: 60 + EXTRA.h,
  maxHeight: 520 + EXTRA.h,
};

async function readBounds(): Promise<Bounds | null> {
  if (!tauri) return null;
  const invoke = tauri.core.invoke;
  const [size, pos, scale] = (await Promise.all([
    invoke("plugin:window|inner_size"),
    invoke("plugin:window|outer_position"),
    invoke("plugin:window|scale_factor"),
  ])) as [{ width: number; height: number }, { x: number; y: number }, number];
  const k = scale || 1;
  return { x: pos.x / k, y: pos.y / k, width: size.width / k, height: size.height / k };
}

async function setBounds(b: Bounds, move: boolean) {
  if (!tauri) return;
  const invoke = tauri.core.invoke;
  // Both at once: one after the other, the far edge jumps for a frame.
  await Promise.all([
    move
      ? invoke("plugin:window|set_position", { value: { Logical: { x: b.x, y: b.y } } })
      : Promise.resolve(),
    invoke("plugin:window|set_size", { value: { Logical: { width: b.width, height: b.height } } }),
  ]);
}

const clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)));

function resized(start: Bounds, edge: Edge, dx: number, dy: number): Bounds {
  let { x, width, height } = start;
  if (edge.x) {
    const w = edge.x === "right" ? start.width + dx : start.width - dx;
    width = clamp(w, LIMITS.minWidth, LIMITS.maxWidth);
    // The left edge moves the window too, so the right edge stays put.
    if (edge.x === "left") x = start.x + (start.width - width);
  }
  if (edge.y) height = clamp(start.height + dy, LIMITS.minHeight, LIMITS.maxHeight);
  return { x, y: start.y, width, height };
}

const px = (n: number) => `${n}px`;
const STRIPS: { edge: Edge; cursor: string; style: Partial<CSSStyleDeclaration> }[] = [
  {
    edge: { x: "left", y: null },
    cursor: "ew-resize",
    style: { left: px(ROOM.side - REACH), top: px(ROOM.top), bottom: px(ROOM.bottom + REACH), width: px(REACH * 2) },
  },
  {
    edge: { x: "right", y: null },
    cursor: "ew-resize",
    style: { right: px(ROOM.side - REACH), top: px(ROOM.top), bottom: px(ROOM.bottom + REACH), width: px(REACH * 2) },
  },
  {
    edge: { x: null, y: "bottom" },
    cursor: "ns-resize",
    style: { left: px(ROOM.side + REACH), right: px(ROOM.side + REACH), bottom: px(ROOM.bottom - REACH), height: px(REACH * 2) },
  },
  {
    edge: { x: "left", y: "bottom" },
    cursor: "nesw-resize",
    style: { left: px(ROOM.side - REACH), bottom: px(ROOM.bottom - REACH), width: px(REACH * 2), height: px(REACH * 2) },
  },
  {
    edge: { x: "right", y: "bottom" },
    cursor: "nwse-resize",
    style: { right: px(ROOM.side - REACH), bottom: px(ROOM.bottom - REACH), width: px(REACH * 2), height: px(REACH * 2) },
  },
];

function addResizeStrip(edge: Edge, cursor: string, style: Partial<CSSStyleDeclaration>) {
  const el = document.createElement("div");
  el.className = "resize-edge";
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, style, { cursor });
  document.body.append(el);

  let drag: { x0: number; y0: number; start: Bounds } | null = null;
  let frame = 0;
  let delta = { dx: 0, dy: 0 };

  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const { pointerId, screenX, screenY } = e;
    el.setPointerCapture(pointerId);
    void readBounds().then((start) => {
      if (start && el.hasPointerCapture(pointerId)) drag = { x0: screenX, y0: screenY, start };
    });
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    delta = { dx: e.screenX - drag.x0, dy: e.screenY - drag.y0 };
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!drag) return;
      void setBounds(resized(drag.start, edge, delta.dx, delta.dy), edge.x === "left").catch(() => {});
    });
  });
  const end = (e: PointerEvent) => {
    drag = null;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}

if (tauri) STRIPS.forEach((s) => addResizeStrip(s.edge, s.cursor, s.style));

render();
