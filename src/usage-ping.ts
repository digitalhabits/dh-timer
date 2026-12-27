/**
 * Anonymous usage count, so we know roughly how many people use the timer.
 * To-Do's (dh-to-do-mirror, apps/todo/src/usage-ping.ts) for the timer.
 *
 * At most once per UTC day the app sends { product, platform, key } to the
 * planner's /api/ping: when it opens, or when its window comes to the front.
 * A window left open sends nothing more; the hourly timer only retries a day
 * whose send failed.
 *
 * Only a build for release sends it: the scripts for the stores and for the
 * direct downloads (scripts/build-*) set VITE_TIMER_STORE, which is also the
 * platform sent. Never before the welcome note is agreed to (eula.ts), or when the user turned it off in Settings ("Send
 * anonymous usage count"). The key is a random id replaced each calendar
 * month, so two months of one install cannot be joined. Nothing about the
 * times set is sent.
 */

import { eulaAccepted } from "./eula";

const PING_URL = "https://plan.digitalhabits.org/api/ping";
const PING_STATE_KEY = "timer.usage-ping";
const ENABLED_KEY = "timer.usage-ping-enabled";
const PING_RETRY_MS = 60 * 60_000;

type Store = "mac" | "windows";
type PingState = { month?: string; key?: string; lastDay?: string };
type TauriWindow = {
  onFocusChanged(handler: (event: { payload: boolean }) => void): Promise<unknown>;
};
type PingWindow = {
  __TAURI__?: { window?: { getCurrentWindow?: () => TauriWindow } };
};

let store: Store | null = null;
let sentDay: string | null = null;
let triedDay: string | null = null;
let inFlight = false;

const utcToday = () => new Date().toISOString().slice(0, 10);

/** On unless the user turned it off. */
export function readUsagePingEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== "0";
  } catch {
    return true;
  }
}

export function writeUsagePingEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? "1" : "0");
  } catch {
    /* No storage: the ping then stays on. */
  }
  if (enabled) void maybeSendUsagePing();
}

function readState(): PingState {
  try {
    return (JSON.parse(localStorage.getItem(PING_STATE_KEY) || "{}") as PingState) || {};
  } catch {
    return {};
  }
}

function writeState(state: PingState): boolean {
  try {
    localStorage.setItem(PING_STATE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

// crypto.randomUUID needs a secure context, which a custom-scheme webview
// may not count as. getRandomValues has no such rule.
function randomUuid(): string {
  if (typeof crypto.randomUUID === "function") {
    try {
      return crypto.randomUUID();
    } catch {
      /* fall through */
    }
  }
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Send today's count, unless it went already or is not allowed. */
export async function maybeSendUsagePing(): Promise<void> {
  const today = utcToday();
  if (!store || sentDay === today || inFlight) return;
  if (!eulaAccepted() || !readUsagePingEnabled()) return;

  const stored = readState();
  if (stored.lastDay === today) {
    sentDay = today;
    return;
  }
  const month = today.slice(0, 7);
  const key = stored.month === month && stored.key ? stored.key : randomUuid();
  // Keep the key before sending, so a retry after a lost reply reuses it.
  // An install that cannot keep its key is not counted, not counted twice.
  if (!writeState({ month, key }) || readState().key !== key) return;
  triedDay = today;
  inFlight = true;
  try {
    const res = await fetch(PING_URL, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ product: "timer", platform: store, key }),
      credentials: "omit",
    });
    if (!res.ok) return;
    writeState({ month, key, lastDay: today });
    sentDay = today;
  } catch {
    // Offline: the hourly retry tries again.
  } finally {
    inFlight = false;
  }
}

/**
 * Count the day when the app opens or its window comes to the front; retry
 * a failed send hourly. `build` is VITE_TIMER_STORE of a production build
 * (main.ts), else undefined. Says whether this build has the setting: a
 * build for release, or dev, which shows it but sends nothing.
 */
export function startUsagePing(build: string | undefined, dev: boolean): boolean {
  if (build !== "mac" && build !== "windows") return dev;
  if (store) return true;
  store = build;
  void maybeSendUsagePing();
  const win = (window as unknown as PingWindow).__TAURI__?.window?.getCurrentWindow?.();
  win?.onFocusChanged(({ payload: focused }) => {
    if (focused) void maybeSendUsagePing();
  }).catch(() => {});
  window.setInterval(() => {
    if (triedDay === utcToday()) void maybeSendUsagePing();
  }, PING_RETRY_MS);
  return true;
}
