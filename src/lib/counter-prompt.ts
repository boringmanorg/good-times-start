/** When this device was told not to ask about being a counter. Kept on the device, per restaurant. */
export const SNOOZE_MS = 12 * 60 * 60_000;
export const NEVER = Infinity;
const key = (rid: string) => `xtsy-counter-prompt:${rid}`;

export function snoozeCounterPrompt(restaurantId: string, ms: number, now = Date.now()): void {
  try { window.localStorage.setItem(key(restaurantId), ms === NEVER ? "never" : String(now + ms)); } catch { /* asks again next time */ }
}
export function counterPromptSnoozed(restaurantId: string, now = Date.now()): boolean {
  try {
    const v = window.localStorage.getItem(key(restaurantId));
    return v === "never" || (!!v && Number(v) > now);
  } catch { return false; }
}
