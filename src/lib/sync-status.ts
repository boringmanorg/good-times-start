import { getDb } from "@/lib/db";

/**
 * Lightweight sync state shared by the shell and the full sync engine.
 * Keeping this separate lets Tables render before the cloud sync bundle loads;
 * local IndexedDB billing and the durable outbox are unaffected.
 */
export type LiveStatus = "connecting" | "live" | "reconnecting" | "off";
let liveStatus: LiveStatus = "off";
const liveListeners = new Set<() => void>();

/** Called by the sync engine; the shell only reads this state. */
export function setLiveStatus(next: LiveStatus) {
  if (next === liveStatus) return;
  liveStatus = next;
  for (const listener of liveListeners) listener();
}

export function getLiveStatus(): LiveStatus {
  return liveStatus;
}

export function onLiveStatus(listener: () => void): () => void {
  liveListeners.add(listener);
  return () => {
    liveListeners.delete(listener);
  };
}

export async function getSyncSnapshot() {
  const db = getDb();
  const [total, pendingOrders, lastSync, error, notice] = await Promise.all([
    db.outbox.count(),
    db.outbox.where("kind").equals("order").count(),
    db.meta.get("lastSyncAt"),
    db.meta.get("syncError"),
    db.meta.get("syncNotice"),
  ]);
  return {
    pendingOrders,
    pendingStock: total - pendingOrders,
    lastSyncAt: typeof lastSync?.value === "number" ? lastSync.value : null,
    error: typeof error?.value === "string" ? error.value : "",
    notice: describeNotice(notice?.value),
  };
}

const KIND_WORDS: Record<string, string> = {
  settings: "restaurant details",
  menu: "menu",
  material: "purchase items",
  supplier: "suppliers",
  order: "settled bills",
};

/** Plain words for changes the cloud refused and this device put back. */
export function describeNotice(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    const n = JSON.parse(value) as { count?: number; kinds?: string[]; prelaunch?: number };
    const parts: string[] = [];
    if (n.prelaunch)
      parts.push(
        `${n.prelaunch} test record${n.prelaunch === 1 ? "" : "s"} from before launch (old bills or kitchen tickets) ${n.prelaunch === 1 ? "was" : "were"} removed from this device. They are not part of the restaurant's books.`,
      );
    if (n.count) {
      const what = (n.kinds ?? []).map((k) => KIND_WORDS[k] ?? k).join(", ");
      parts.push(
        `${n.count} change${n.count === 1 ? "" : "s"} to ${what || "records"} ${n.count === 1 ? "was" : "were"} undone: only the owner or a manager can make ${n.count === 1 ? "it" : "them"}.`,
      );
    }
    return parts.length ? `${parts.join(" ")} Everything else synced normally.` : "";
  } catch {
    return "";
  }
}

export async function clearSyncNotice() {
  await getDb().meta.delete("syncNotice");
}

export async function saveSyncError(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" &&
          error !== null &&
          "message" in error &&
          typeof (error as { message: unknown }).message === "string"
        ? (error as { message: string }).message
        : "Sync could not be completed.";
  await getDb().meta.put({ key: "syncError", value: message.slice(0, 500) });
}
