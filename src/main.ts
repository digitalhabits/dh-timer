import "./timer.css";
import { changeCustom, customColors, readColor, saveColor, showColor } from "./colors";
import { acceptEula, eulaAccepted } from "./eula";
import { maybeSendUsagePing, readUsagePingEnabled, startUsagePing, writeUsagePingEnabled } from "./usage-ping";

/**
 * The whole app is this one note: a countdown that floats above every other
 * window (src-tauri/src/lib.rs). The controls show when the pointer is on
 * the note. Click the time to set it. A time of 0 counts up instead, as a
 * stopwatch. The app opens at the last time set, a stopwatch included.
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

/** The time until one is set. */
const FALLBACK_MS = 10 * 60_000;
/** The longest countdown. A stopwatch runs on past it. */
const MAX_MS = 24 * 3_600_000 - 1_000;
/** The last time set, kept for the next time the app opens. */
const DURATION_KEY = "timer.duration-ms";
/** 0.2.0 before release: a default time chosen in the settings. It is read once, then dropped. */
const OLD_DEFAULT_KEY = "timer.default-ms";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const note = $<HTMLDivElement>("note");
const timeButton = $<HTMLButtonElement>("time");
const timeInput = $<HTMLInputElement>("time-input");
const playButton = $<HTMLButtonElement>("play");
const resetButton = $<HTMLButtonElement>("reset");
const closeButton = $<HTMLButtonElement>("close");
const settingsButton = $<HTMLButtonElement>("settings-button");
const settingsPanel = $<HTMLDivElement>("settings");
const settingsDone = $<HTMLButtonElement>("settings-done");
const usageSwitch = $<HTMLInputElement>("usage-ping");
const usageRow = $<HTMLLabelElement>("usage-row");
const colors = $<HTMLFieldSetElement>("colors");
const customRow = $<HTMLDivElement>("custom-colors");
const customBackground = $<HTMLInputElement>("custom-background");
const customText = $<HTMLInputElement>("custom-text");
const support = $<HTMLAnchorElement>("support");
const updateLine = $<HTMLButtonElement>("update");
const settingsUpdate = $<HTMLButtonElement>("settings-update");
const welcome = $<HTMLDivElement>("welcome");
const welcomeBody = $<HTMLDivElement>("welcome-body");
const welcomeAgree = $<HTMLInputElement>("welcome-agree");
const welcomeContinue = $<HTMLButtonElement>("welcome-continue");

function readDuration(): number {
  try {
    const old = localStorage.getItem(OLD_DEFAULT_KEY);
    if (old !== null) {
      if (localStorage.getItem(DURATION_KEY) === null) localStorage.setItem(DURATION_KEY, old);
      localStorage.removeItem(OLD_DEFAULT_KEY);
    }
    const raw = localStorage.getItem(DURATION_KEY);
    const saved = Number(raw);
    if (raw !== null && Number.isFinite(saved) && saved >= 0) return Math.min(saved, MAX_MS);
  } catch {
    /* No storage: use the fallback. */
  }
  return FALLBACK_MS;
}

function saveDuration(ms: number) {
  try {
    localStorage.setItem(DURATION_KEY, String(ms));
  } catch {
    /* Not kept for next time. */
  }
}

/** The last time set: what the app opens at, and what Reset goes back to. 0 is a stopwatch. */
let durationMs = readDuration();
/** While paused: the time left, or in a stopwatch the time counted. */
let heldMs = durationMs;
/**
 * Set while the timer runs: the moment a countdown reaches zero, or the
 * moment a stopwatch would have shown 0:00.
 */
let mark: number | null = null;
let ticker: number | null = null;
let done = false;
/** How wide the time is, in em (setChars). */
let emWide = 3.3;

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
  renderSupport();
}

/** A newer version, for a copy that is not from a store ("Updates" below). */
let update: { state: "none" | "installing" | "failed" } | { state: "found"; version: string } = { state: "none" };

function updateText(): string {
  if (update.state === "found") return `Update to ${update.version}`;
  if (update.state === "installing") return "Updating…";
  if (update.state === "failed") return "Update failed. Download it";
  return "";
}

/**
 * The link to support the Centre, or in its place the line that there is a
 * newer version. Not while the timer runs, and only where it fits under the
 * time without moving it (--fit in timer.css has the size).
 */
function renderSupport() {
  const { clientWidth: w, clientHeight: h } = note;
  const digits = 0.72 * Math.min((0.94 * w) / emWide, 320);
  // 25 px for the buttons above, 22 px for the link below.
  const fits = w >= 202 && (h - digits) / 2 >= 22 && h - digits >= 47;
  const shown = fits && mark === null && welcome.hidden && settingsPanel.hidden;
  const update = updateText();
  support.hidden = !shown || update !== "";
  updateLine.hidden = !shown || update === "";
  // An update opens the app again, so not in the middle of a countdown.
  settingsUpdate.hidden = update === "" || mark !== null;
  updateLine.textContent = settingsUpdate.textContent = update;
}
new ResizeObserver(renderSupport).observe(note);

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
    saveDuration(ms);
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
  if (!wide) return;
  emWide = wide;
  note.style.setProperty("--em-wide", wide.toFixed(3));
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

showColor(readColor());

/** Show which color is chosen, and the two pickers when it is the custom one. */
function renderColors() {
  const color = readColor();
  for (const input of colors.querySelectorAll("input")) input.checked = input.value === color;
  customRow.hidden = color !== "custom";
  const { background, text } = customColors();
  customBackground.value = background;
  customText.value = text;
}

colors.addEventListener("change", (e) => {
  const color = (e.target as HTMLInputElement).value;
  saveColor(color);
  showColor(color);
  renderColors();
});
customBackground.addEventListener("input", () => {
  changeCustom({ background: customBackground.value });
  showColor("custom");
  // The text can change with it, from dark to light.
  customText.value = customColors().text;
});
customText.addEventListener("input", () => {
  changeCustom({ text: customText.value });
  showColor("custom");
});

/** Only a build for release sends the usage count (usage-ping.ts), so only that, and dev, has its switch. */
const hasUsageCount = startUsagePing(
  import.meta.env.PROD ? import.meta.env.VITE_TIMER_STORE : undefined,
  import.meta.env.DEV,
);
usageRow.hidden = !hasUsageCount;

/** The settings need this much room. A smaller note grows for them, and shrinks
 * back, unless the reader has resized it meanwhile. */
const SETTINGS_SIZE = { width: 210, height: 100 };
type Size = { width: number; height: number };
let grown: { from: Size; to: Size } | null = null;

function openSettings() {
  if (!settingsPanel.hidden) return;
  closeEditor(false);
  usageSwitch.checked = readUsagePingEnabled();
  renderColors();
  settingsPanel.hidden = false;
  const { offsetWidth: width, offsetHeight: height } = note;
  if (width < SETTINGS_SIZE.width || height < SETTINGS_SIZE.height) {
    const to = { width: Math.max(width, SETTINGS_SIZE.width), height: Math.max(height, SETTINGS_SIZE.height) };
    grown = { from: { width, height }, to };
    void resizeNote(to).catch(() => {});
  }
  note.classList.add("settings-open");
  settingsButton.setAttribute("aria-expanded", "true");
  renderSupport();
  colors.querySelector<HTMLInputElement>("input:checked")?.focus();
}

function closeSettings() {
  if (settingsPanel.hidden) return;
  settingsPanel.hidden = true;
  note.classList.remove("settings-open");
  settingsButton.setAttribute("aria-expanded", "false");
  if (grown && Math.abs(note.offsetWidth - grown.to.width) <= 2 && Math.abs(note.offsetHeight - grown.to.height) <= 2) {
    void resizeNote(grown.from).catch(() => {});
  }
  grown = null;
  keepSize();
  render();
}

settingsButton.addEventListener("click", () => {
  if (dragged) return;
  if (settingsPanel.hidden) openSettings();
  else closeSettings();
});
settingsDone.addEventListener("click", closeSettings);
usageSwitch.addEventListener("change", () => writeUsagePingEnabled(usageSwitch.checked));
settingsPanel.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    closeSettings();
  }
});

// A click outside the window (in another app) is the same as Enter: a good
// time is kept, and the timer starts. A time that is not good is dropped.
// Open settings close.
window.addEventListener("blur", () => {
  // The system's color picker is a window of its own. Stay open for it.
  if (!settingsPanel.hidden && readColor() === "custom") return;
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
  closeSettings();
});

const wake = () => note.classList.remove("idle");
note.addEventListener("pointerenter", wake);
note.addEventListener("pointermove", wake);
window.addEventListener("focus", wake);
note.addEventListener("focusin", wake);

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
  // The timer's keys wait until the welcome note is agreed to.
  if (!welcome.hidden) return;
  if ((e.metaKey || e.ctrlKey) && e.key === ",") {
    e.preventDefault();
    if (settingsPanel.hidden) openSettings();
    else closeSettings();
    return;
  }
  if (!timeInput.hidden || !settingsPanel.hidden) return;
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
  if ((e.target as HTMLElement).closest(".ctl, .corner, .time-input, .settings-switch, .settings-done, .colors, .custom-colors, .support, .welcome a, .welcome input, .welcome label, .welcome button")) return;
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

// --- Welcome -------------------------------------------------------------

/**
 * The first time, the note opens larger and asks for the End User License
 * Agreement. Continue shrinks it to the timer. In dev it shows each time, as
 * in To-Do.
 */
const WELCOME_WIDTH = 374;
/** The note's size until the reader changes it (lib.rs). */
const NOTE_SIZE: Size = { width: 210, height: 106 };
const SIZE_KEY = "timer.size";

/** The size the reader last dragged the note to. */
function readSize(): Size {
  try {
    const saved = JSON.parse(localStorage.getItem(SIZE_KEY) || "null") as Partial<Size> | null;
    const { width, height } = saved ?? {};
    if (typeof width === "number" && typeof height === "number") {
      return {
        width: clamp(width, LIMITS.minWidth - EXTRA.w, LIMITS.maxWidth - EXTRA.w),
        height: clamp(height, LIMITS.minHeight - EXTRA.h, LIMITS.maxHeight - EXTRA.h),
      };
    }
  } catch {
    /* No storage, or not ours: the first size. */
  }
  return NOTE_SIZE;
}

/**
 * Keep the size whenever it changes, from our edges or the system's. Not while
 * the welcome note or the settings are open: those can make the note larger.
 */
let sizeTimer = 0;
function keepSize() {
  window.clearTimeout(sizeTimer);
  sizeTimer = window.setTimeout(() => {
    if (!welcome.hidden || !settingsPanel.hidden) return;
    const { offsetWidth: width, offsetHeight: height } = note;
    const saved = readSize();
    if (width === saved.width && height === saved.height) return;
    try {
      localStorage.setItem(SIZE_KEY, JSON.stringify({ width, height }));
    } catch {
      /* Not kept for next time. */
    }
  }, 200);
}
window.addEventListener("resize", keepSize);

/** Resize the note. Its top right corner, where the app opens, stays put. */
async function resizeNote(size: { width: number; height: number }) {
  const b = await readBounds();
  if (!b) return;
  const width = size.width + EXTRA.w;
  await setBounds({ x: b.x + b.width - width, y: b.y, width, height: size.height + EXTRA.h }, true);
}

async function openWelcome() {
  $("welcome-count").hidden = !hasUsageCount;
  welcomeBody.style.width = `${WELCOME_WIDTH}px`;
  welcome.hidden = false;
  note.classList.add("welcome-open");
  renderSupport();
  // The text's height is known only once the font is in.
  await document.fonts.ready;
  // 2 more each way for the note's border, or the text would scroll.
  await resizeNote({ width: WELCOME_WIDTH + 2, height: welcomeBody.offsetHeight + 2 }).catch(() => {});
  welcome.classList.add("ready");
  welcomeAgree.focus({ preventScroll: true });
}

function closeWelcome() {
  acceptEula();
  void maybeSendUsagePing();
  void checkForUpdate();
  welcome.classList.remove("ready");
  void resizeNote(readSize())
    .catch(() => {})
    .then(() => {
      welcome.hidden = true;
      note.classList.remove("welcome-open");
      render();
    });
}

welcomeAgree.addEventListener("change", () => {
  welcomeContinue.disabled = !welcomeAgree.checked;
});
welcomeContinue.addEventListener("click", closeWelcome);

const showNote = () => (document.body.style.visibility = "");
if (import.meta.env.DEV || !eulaAccepted()) {
  void openWelcome();
  showNote();
} else {
  // Only then show it, so it does not change size in view.
  void resizeNote(readSize()).catch(() => {}).then(showNote);
}

// --- Updates -------------------------------------------------------------

updateLine.addEventListener("click", () => void installUpdate());
settingsUpdate.addEventListener("click", () => void installUpdate());
if (eulaAccepted()) void checkForUpdate();
window.setInterval(() => {
  if (eulaAccepted()) void checkForUpdate();
}, 6 * 3_600_000);

/**
 * Ask if there is a newer version. Only a copy that is not from a store does
 * (updates.rs); the others always hear that there is none.
 */
async function checkForUpdate() {
  if (!tauri || update.state === "installing") return;
  try {
    const version = await tauri.core.invoke("check_for_update");
    if (typeof version === "string") update = { state: "found", version };
    renderSupport();
  } catch {
    /* Offline, for example. It asks again later. */
  }
}

/** Nothing is downloaded before this click. The app then opens again by itself. */
async function installUpdate() {
  if (!tauri || update.state === "installing") return;
  if (update.state === "failed") {
    void tauri.core.invoke("open_page", { page: "download" });
    return;
  }
  update = { state: "installing" };
  renderSupport();
  try {
    await tauri.core.invoke("install_update");
  } catch {
    // For example, no right to change the app on this computer.
    update = { state: "failed" };
    renderSupport();
  }
}

// --- Links ---------------------------------------------------------------

// lib.rs has the addresses, and opens them in the browser.
note.addEventListener("click", (e) => {
  const link = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-page]");
  if (!link) return;
  e.preventDefault();
  if (tauri) void tauri.core.invoke("open_page", { page: link.dataset.page });
  else window.open(link.href, "_blank", "noopener");
});

render();
