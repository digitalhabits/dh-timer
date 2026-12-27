/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "mac" or "windows" in a build for release, from a store or not (usage-ping.ts). */
  readonly VITE_TIMER_STORE?: string;
}
