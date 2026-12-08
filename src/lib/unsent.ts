/**
 * Changes saved on this device that the cloud hasn't got yet. They upload under whoever is signed in,
 * so an admin's change (roles, menu, settings) left unsent at sign-out would be sent by the next
 * login, refused by the cloud and undone on this device. Sign-out and the Roles screen therefore
 * send first and say plainly when something is still waiting (9 Dec 2026).
 */
import { getDb } from "./db";

export function unsentWarning(count: number): string | null {
  if (count <= 0) return null;
  return `${count} change${count === 1 ? "" : "s"} on this device ${count === 1 ? "has" : "have"}n't reached the cloud yet. If you sign out now, ${count === 1 ? "it" : "they"} may be lost or undone. Sign out anyway?`;
}

/** Try to send what's waiting (a few seconds at most) and return how many changes are still unsent. */
export async function sendPending(restaurantId: string | null | undefined, waitMs = 6000): Promise<number> {
  const count = () => getDb().outbox.count();
  if (!restaurantId || (await count()) === 0) return restaurantId ? 0 : count();
  if (typeof navigator === "undefined" || navigator.onLine !== false) {
    const { syncCloudData } = await import("./cloud-sync");
    await Promise.race([syncCloudData(restaurantId).catch(() => undefined), new Promise((r) => setTimeout(r, waitMs))]);
  }
  return count();
}

/** True when it is fine to sign out: nothing is waiting, or the person chose to leave anyway. */
export async function safeToSignOut(restaurantId: string | null | undefined): Promise<boolean> {
  const warning = unsentWarning(await sendPending(restaurantId).catch(() => 0));
  return !warning || typeof window === "undefined" || window.confirm(warning);
}
