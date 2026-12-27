/**
 * The note's color, chosen in the settings and kept for next time. timer.css
 * has the ready-made ones. Custom has two colors, one for the background and
 * one for the text; the rest of the note's colors are mixed from them here.
 */
const COLORS = ["yellow", "cream", "blue", "green", "black", "custom"];
const COLOR_KEY = "timer.color";
const CUSTOM_KEY = "timer.custom-color";
/** The custom color To-Do and Blocker start with. */
const FIRST_BACKGROUND = "#b8d1de";
const DARK_TEXT = "#1b3d4a";
const LIGHT_TEXT = "#f4f1ec";

/** Without a text color, the text is dark or light, whichever reads best. */
type Custom = { background: string; text?: string };
type Rgb = [number, number, number];

const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

export function readColor(): string {
  try {
    const saved = localStorage.getItem(COLOR_KEY);
    if (saved && COLORS.includes(saved)) return saved;
  } catch {
    /* No storage: the first color. */
  }
  return COLORS[0];
}

export function saveColor(color: string) {
  try {
    localStorage.setItem(COLOR_KEY, color);
  } catch {
    /* Not kept for next time. */
  }
}

let custom = readCustom();

function readCustom(): Custom {
  try {
    const saved = JSON.parse(localStorage.getItem(CUSTOM_KEY) || "null") as Partial<Custom> | null;
    if (isHex(saved?.background)) {
      return { background: saved.background, text: isHex(saved.text) ? saved.text : undefined };
    }
  } catch {
    /* No storage, or not ours: start again. */
  }
  return { background: FIRST_BACKGROUND };
}

export function changeCustom(change: Partial<Custom>) {
  custom = { ...custom, ...change };
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(custom));
  } catch {
    /* Not kept for next time. */
  }
}

export const customColors = () => ({
  background: custom.background,
  text: custom.text ?? readableOn(custom.background),
});

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** `a` with this much of `b` in it, from 0 to 1. */
function mix(a: string, b: string, amount: number): string {
  const to = rgb(b);
  return `rgb(${rgb(a).map((v, i) => Math.round(v + (to[i] - v) * amount)).join(", ")})`;
}

/** WCAG's relative luminance. */
function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Our dark or light text, or plain black or white where neither reads well. */
function readableOn(background: string): string {
  const best = (a: string, b: string) => (contrast(background, a) >= contrast(background, b) ? a : b);
  const ours = best(DARK_TEXT, LIGHT_TEXT);
  return contrast(background, ours) >= 4.5 ? ours : best("#000000", "#ffffff");
}

function mixedColors(): Record<string, string> {
  const { background, text } = customColors();
  // For the settings, the buttons and the welcome note: readable whatever the text color
  // is, so there is always a way back.
  const ui = readableOn(background);
  const dark = luminance(ui) > 0.5;
  const faint = (amount: number) => `rgba(${rgb(ui).join(", ")}, ${amount})`;
  return {
    "--top": background,
    "--bottom": mix(background, "#ffffff", dark ? 0.06 : 0.25),
    "--glow-top": mix(background, text, 0.3),
    "--glow-bottom": mix(background, text, 0.18),
    "--edge": faint(0.2),
    "--ink": text,
    "--ink-soft": mix(text, background, 0.2),
    "--accent": text,
    "--tint": rgb(ui).join(", "),
    "--ui": ui,
    "--ui-soft": mix(ui, background, contrast(background, ui) > 7 ? 0.2 : 0),
    "--on-accent": background,
    "--box": faint(0.08),
    "--logo": ui,
    "--hands": ui,
    "color-scheme": dark ? "dark" : "light",
  };
}

/** Color the note. */
export function showColor(color: string) {
  const root = document.documentElement;
  root.dataset.color = color;
  root.removeAttribute("style");
  if (color !== "custom") return;
  for (const [name, value] of Object.entries(mixedColors())) root.style.setProperty(name, value);
}
