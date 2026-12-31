import { getDb, getSettings, markDirty, saveSettings } from "./db";
import { closePlan, closedDishes } from "./tandoor-logic";

async function setAvailable(ids: string[], available: boolean) {
  const db = getDb();
  await db.transaction("rw", db.menu, async () => { for (const id of ids) await db.menu.update(id, { available }); });
  await markDirty(...ids.map((id): ["menu", string] => ["menu", id]));
}

/** Switch the chosen dishes off everywhere. Returns how many were switched off. */
export async function closeTandoor(chosen: Set<string>, by: string): Promise<number> {
  const { ids, picks } = closePlan(await getDb().menu.toArray(), chosen);
  if (!ids.length) return 0;
  // Remember the list first: if this stops halfway, "Open tandoor" still brings every dish back.
  await saveSettings({ ...(await getSettings()), tandoorPicks: picks, tandoorClosed: { at: Date.now(), by, ids } });
  await setAvailable(ids, false);
  return ids.length;
}

/** Bring back exactly the dishes that closing switched off. */
export async function openTandoor(): Promise<number> {
  const settings = await getSettings();
  const ids = closedDishes(await getDb().menu.toArray(), settings).map((m) => m.id);
  if (ids.length) await setAvailable(ids, true);
  const { tandoorClosed: _done, ...rest } = settings;
  await saveSettings(rest);
  return ids.length;
}
