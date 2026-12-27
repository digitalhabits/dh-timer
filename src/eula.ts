/**
 * The welcome note (index.html, main.ts), agreed to once on this device, as
 * in To-Do. The usage count waits for it. Raise EULA_REVISION to ask
 * everyone again.
 */
const EULA_KEY = "timer.eula";
const EULA_REVISION = 1;

export function eulaAccepted(): boolean {
  try {
    const stored = JSON.parse(localStorage.getItem(EULA_KEY) || "null") as { acceptedRevision?: number } | null;
    return stored?.acceptedRevision === EULA_REVISION;
  } catch {
    return false;
  }
}

export function acceptEula(): void {
  try {
    localStorage.setItem(EULA_KEY, JSON.stringify({ acceptedRevision: EULA_REVISION, acceptedAt: Date.now() }));
  } catch {
    /* The welcome note shows again next time. */
  }
}
