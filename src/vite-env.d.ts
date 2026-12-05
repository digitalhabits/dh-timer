/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "mac" or "windows" in a store build (usage-ping.ts). */
  readonly VITE_TIMER_STORE?: string;
}
